// The stack sculpture on WebGPU: a compute shader gives every particle real physics (a spring to
// its place, drag, swirling currents and a push from the pointer), then draws them straight from
// GPU memory. Nothing travels back to JavaScript. webgl.js runs the same physics on older browsers.
const PHYSICS = /* wgsl */ `
struct Uniforms {
  time: f32, delta: f32, morph: f32, stir: f32,
  pointer: vec2f, push: f32, shock: f32,
  yaw: f32, pitch: f32, scale: f32, size: f32,
  offset: vec2f, aspect: f32, focal: f32,
  shapeA: u32, shapeB: u32, pixel: vec2f,
}
@group(0) @binding(0) var<uniform> u: Uniforms;
@group(0) @binding(1) var<storage, read_write> position: array<vec4f>;
@group(0) @binding(2) var<storage, read_write> velocity: array<vec4f>;
@group(0) @binding(3) var<storage, read> targets: array<vec4f>;

fn turn(p: vec3f) -> vec3f {
  let cy = cos(u.yaw); let sy = sin(u.yaw);
  let cp = cos(u.pitch); let sp = sin(u.pitch);
  let q = vec3f(p.x * cy + p.z * sy, p.y, p.z * cy - p.x * sy);
  return vec3f(q.x, q.y * cp - q.z * sp, q.y * sp + q.z * cp);
}

fn current(p: vec3f, t: f32) -> vec3f {
  return vec3f(
    sin(p.y * 3.1 + t) + cos(p.z * 2.7 - t * 0.7),
    sin(p.z * 2.9 + t * 0.9) + cos(p.x * 3.3 + t),
    sin(p.x * 3.0 - t) + cos(p.y * 2.6 + t * 0.8)
  );
}

@compute @workgroup_size(64)
fn simulate(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x;
  let count = arrayLength(&position);
  if (i >= count) { return; }
  var p = position[i].xyz;
  var v = velocity[i].xyz;
  let a = targets[u.shapeA * count + i];
  let b = targets[u.shapeB * count + i];
  let seed = a.w;
  let t = smoothstep(0.0, 1.0, clamp(u.morph * 1.7 - seed * 0.7, 0.0, 1.0));
  let home = turn(mix(a.xyz, b.xyz, t)) * u.scale + vec3f(u.offset, 0.0);
  let loose = sin(t * 3.14159);

  var force = (home - p) * mix(46.0, 15.0, loose);
  force += current(p * 1.3 + seed, u.time * 0.6) * (0.12 + loose * 7.5 + u.stir * 5.0) * (0.5 + seed);

  let away = p.xy - u.pointer;
  let distance = length(away) + 0.0001;
  let near = max(0.0, 1.0 - distance / 0.42);
  force += vec3f(away / distance, 0.35 * (seed - 0.5)) * near * near * 62.0 * u.push;
  force += vec3f(away / distance, seed - 0.5) * exp(-pow((distance - u.shock * 2.6) * 7.0, 2.0)) * 80.0 * exp(-u.shock * 2.2) * step(0.0, u.shock);

  v = (v + force * u.delta) * exp(-6.2 * u.delta);
  p += v * u.delta;
  position[i] = vec4f(p, seed);
  velocity[i] = vec4f(v, t);
}`;

const DRAWING = /* wgsl */ `
struct Uniforms {
  time: f32, delta: f32, morph: f32, stir: f32,
  pointer: vec2f, push: f32, shock: f32,
  yaw: f32, pitch: f32, scale: f32, size: f32,
  offset: vec2f, aspect: f32, focal: f32,
  shapeA: u32, shapeB: u32, pixel: vec2f,
}
@group(0) @binding(0) var<uniform> u: Uniforms;
@group(0) @binding(1) var<storage, read> position: array<vec4f>;
@group(0) @binding(2) var<storage, read> velocity: array<vec4f>;

struct Point {
  @builtin(position) at: vec4f,
  @location(0) uv: vec2f,
  @location(1) color: vec3f,
}

@vertex
fn vertex(@builtin(vertex_index) corner: u32, @builtin(instance_index) i: u32) -> Point {
  let p = position[i];
  let speed = length(velocity[i].xyz);
  let uv = vec2f(f32(corner & 1u), f32(corner >> 1u)) * 2.0 - 1.0;
  let w = 4.2 - p.z;
  let size = u.size * (0.65 + p.w * 0.8) * (4.2 / w);
  var out: Point;
  out.at = vec4f((p.x * u.focal / u.aspect) / w + uv.x * size * u.pixel.x, p.y * u.focal / w + uv.y * size * u.pixel.y, 0.0, 1.0);
  out.uv = uv;
  let depth = clamp(0.62 + p.z * 0.55, 0.16, 1.0);
  let heat = clamp(max(speed - 0.3, 0.0) * 0.55, 0.0, 1.0);
  out.color = mix(vec3f(0.933, 0.922, 0.890) * 0.5, vec3f(1.0, 0.82, 0.0) * 0.85, heat) * depth;
  return out;
}

@fragment
fn fragment(in: Point) -> @location(0) vec4f {
  let edge = 1.0 - smoothstep(0.55, 1.0, dot(in.uv, in.uv));
  return vec4f(in.color * edge, 1.0);
}`;

export async function createWebGPU(canvas, count, targets, settled) {
  const adapter = await navigator.gpu?.requestAdapter({ powerPreference: "high-performance" });
  if (!adapter || adapter.info?.isFallbackAdapter) return null;
  const device = await adapter.requestDevice();
  const format = navigator.gpu.getPreferredCanvasFormat();

  const storage = (data, extra = 0) => {
    const buffer = device.createBuffer({ size: data.byteLength, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST | extra });
    device.queue.writeBuffer(buffer, 0, data);
    return buffer;
  };
  const start = settled(targets, count);
  const position = storage(start);
  const velocity = storage(new Float32Array(count * 4));
  const goals = storage(targets);
  const uniforms = device.createBuffer({ size: 80, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });

  const drawing = device.createShaderModule({ code: DRAWING });
  const [simulate, render] = await Promise.all([
    device.createComputePipelineAsync({ layout: "auto", compute: { module: device.createShaderModule({ code: PHYSICS }), entryPoint: "simulate" } }),
    device.createRenderPipelineAsync({
      layout: "auto",
      vertex: { module: drawing, entryPoint: "vertex" },
      fragment: {
        module: drawing,
        entryPoint: "fragment",
        targets: [{ format, blend: { color: { srcFactor: "one", dstFactor: "one" }, alpha: { srcFactor: "one", dstFactor: "one" } } }],
      },
      primitive: { topology: "triangle-strip" },
    }),
  ]);
  // Claim the canvas last: if anything above failed, it's still free for WebGL.
  const context = canvas.getContext("webgpu");
  context.configure({ device, format, alphaMode: "opaque" });

  const bind = (pipeline, buffers) =>
    device.createBindGroup({ layout: pipeline.getBindGroupLayout(0), entries: buffers.map((buffer, binding) => ({ binding, resource: { buffer } })) });
  const simulation = bind(simulate, [uniforms, position, velocity, goals]);
  const scene = bind(render, [uniforms, position, velocity]);

  const block = new ArrayBuffer(80);
  const floats = new Float32Array(block);
  const ints = new Uint32Array(block);

  let lost = false;
  device.lost.then(() => {
    lost = true;
  });

  return {
    label: "WebGPU compute",
    draw(s) {
      if (lost) return;
      floats.set([
        s.time, s.delta, s.morph, s.stir,
        s.pointer[0], s.pointer[1], s.push, s.shock,
        s.yaw, s.pitch, s.scale, s.size,
        s.offset[0], s.offset[1], s.aspect, s.focal,
      ]);
      ints[16] = s.shapeA;
      ints[17] = s.shapeB;
      floats[18] = 2 / canvas.width;
      floats[19] = 2 / canvas.height;
      device.queue.writeBuffer(uniforms, 0, block);

      const encoder = device.createCommandEncoder();
      const compute = encoder.beginComputePass();
      compute.setPipeline(simulate);
      compute.setBindGroup(0, simulation);
      compute.dispatchWorkgroups(Math.ceil(count / 64));
      compute.end();
      const pass = encoder.beginRenderPass({
        colorAttachments: [
          { view: context.getCurrentTexture().createView(), clearValue: { r: 0.0392, g: 0.0392, b: 0.0353, a: 1 }, loadOp: "clear", storeOp: "store" },
        ],
      });
      pass.setPipeline(render);
      pass.setBindGroup(0, scene);
      pass.draw(4, count);
      pass.end();
      device.queue.submit([encoder.finish()]);
    },
    destroy: () => device.destroy(),
  };
}
