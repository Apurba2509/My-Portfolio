// The same particle physics as webgpu.js for browsers without WebGPU, run on the GPU through
// WebGL2 transform feedback.
import { createProgram, getGL } from "../gl";

const PHYSICS = `#version 300 es
layout(location=0) in vec4 aPosition;
layout(location=1) in vec4 aVelocity;
layout(location=2) in vec4 aFrom;
layout(location=3) in vec4 aTo;
uniform float uTime, uDelta, uMorph, uStir, uPush, uShock, uYaw, uPitch, uScale;
uniform vec2 uPointer, uOffset;
out vec4 oPosition;
out vec4 oVelocity;

vec3 turn(vec3 p) {
  float cy = cos(uYaw), sy = sin(uYaw), cp = cos(uPitch), sp = sin(uPitch);
  vec3 q = vec3(p.x * cy + p.z * sy, p.y, p.z * cy - p.x * sy);
  return vec3(q.x, q.y * cp - q.z * sp, q.y * sp + q.z * cp);
}
vec3 current(vec3 p, float t) {
  return vec3(
    sin(p.y * 3.1 + t) + cos(p.z * 2.7 - t * 0.7),
    sin(p.z * 2.9 + t * 0.9) + cos(p.x * 3.3 + t),
    sin(p.x * 3.0 - t) + cos(p.y * 2.6 + t * 0.8)
  );
}
void main() {
  vec3 p = aPosition.xyz, v = aVelocity.xyz;
  float seed = aFrom.w;
  float t = smoothstep(0.0, 1.0, clamp(uMorph * 1.7 - seed * 0.7, 0.0, 1.0));
  vec3 home = turn(mix(aFrom.xyz, aTo.xyz, t)) * uScale + vec3(uOffset, 0.0);
  float loose = sin(t * 3.14159);
  vec3 force = (home - p) * mix(46.0, 15.0, loose);
  force += current(p * 1.3 + seed, uTime * 0.6) * (0.12 + loose * 7.5 + uStir * 5.0) * (0.5 + seed);
  vec2 away = p.xy - uPointer;
  float d = length(away) + 0.0001;
  float near = max(0.0, 1.0 - d / 0.42);
  force += vec3(away / d, 0.35 * (seed - 0.5)) * near * near * 62.0 * uPush;
  force += vec3(away / d, seed - 0.5) * exp(-pow((d - uShock * 2.6) * 7.0, 2.0)) * 80.0 * exp(-uShock * 2.2) * step(0.0, uShock);
  v = (v + force * uDelta) * exp(-6.2 * uDelta);
  p += v * uDelta;
  oPosition = vec4(p, seed);
  oVelocity = vec4(v, t);
}`;

const NOTHING = `#version 300 es
precision mediump float;
void main() {}`;

const DRAW_VERTEX = `#version 300 es
layout(location=0) in vec4 aPosition;
layout(location=1) in vec4 aVelocity;
uniform float uAspect, uFocal, uSize;
out vec3 vColor;
void main() {
  vec4 p = aPosition;
  float w = 4.2 - p.z;
  gl_Position = vec4(p.x * uFocal / uAspect / w, p.y * uFocal / w, 0.0, 1.0);
  gl_PointSize = uSize * 2.0 * (0.65 + p.w * 0.8) * (4.2 / w);
  float depth = clamp(0.62 + p.z * 0.55, 0.16, 1.0);
  float heat = clamp(max(length(aVelocity.xyz) - 0.3, 0.0) * 0.55, 0.0, 1.0);
  vColor = mix(vec3(0.933, 0.922, 0.890) * 0.62, vec3(1.0, 0.82, 0.0) * 0.95, heat) * depth;
}`;

const DRAW_FRAGMENT = `#version 300 es
precision mediump float;
in vec3 vColor;
out vec4 outColor;
void main() {
  vec2 uv = gl_PointCoord * 2.0 - 1.0;
  outColor = vec4(vColor * (1.0 - smoothstep(0.55, 1.0, dot(uv, uv))), 1.0);
}`;

export function createWebGL(canvas, count, targets, settled) {
  const gl = getGL(canvas, { antialias: false, alpha: false });
  if (!gl) return null;
  const physics = createProgram(gl, PHYSICS, NOTHING, ["oPosition", "oVelocity"]);
  const points = createProgram(gl, DRAW_VERTEX, DRAW_FRAGMENT);

  const goals = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, goals);
  gl.bufferData(gl.ARRAY_BUFFER, targets, gl.STATIC_DRAW);

  const start = new Float32Array(count * 8);
  const places = settled(targets, count);
  for (let i = 0; i < count; i++) start.set(places.subarray(i * 4, i * 4 + 4), i * 8);
  // Two copies of the particles: each step reads one and writes the other.
  const copies = [0, 1].map(() => {
    const buffer = gl.createBuffer();
    const array = gl.createVertexArray();
    gl.bindVertexArray(array);
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, start, gl.DYNAMIC_COPY);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 32, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 32, 16);
    return { buffer, array };
  });
  const feedback = gl.createTransformFeedback();
  gl.bindVertexArray(null);
  gl.bindBuffer(gl.ARRAY_BUFFER, null);
  let turn = 0;

  return {
    label: "WebGL2",
    draw(s) {
      const from = copies[turn];
      const to = copies[1 - turn];
      turn = 1 - turn;

      gl.useProgram(physics.program);
      gl.bindVertexArray(from.array);
      gl.bindBuffer(gl.ARRAY_BUFFER, goals);
      gl.enableVertexAttribArray(2);
      gl.vertexAttribPointer(2, 4, gl.FLOAT, false, 16, s.shapeA * count * 16);
      gl.enableVertexAttribArray(3);
      gl.vertexAttribPointer(3, 4, gl.FLOAT, false, 16, s.shapeB * count * 16);
      gl.bindBuffer(gl.ARRAY_BUFFER, null);
      const { u } = physics;
      gl.uniform1f(u.uTime, s.time);
      gl.uniform1f(u.uDelta, s.delta);
      gl.uniform1f(u.uMorph, s.morph);
      gl.uniform1f(u.uStir, s.stir);
      gl.uniform1f(u.uPush, s.push);
      gl.uniform1f(u.uShock, s.shock);
      gl.uniform1f(u.uYaw, s.yaw);
      gl.uniform1f(u.uPitch, s.pitch);
      gl.uniform1f(u.uScale, s.scale);
      gl.uniform2fv(u.uPointer, s.pointer);
      gl.uniform2fv(u.uOffset, s.offset);
      gl.enable(gl.RASTERIZER_DISCARD);
      gl.bindTransformFeedback(gl.TRANSFORM_FEEDBACK, feedback);
      gl.bindBufferBase(gl.TRANSFORM_FEEDBACK_BUFFER, 0, to.buffer);
      gl.beginTransformFeedback(gl.POINTS);
      gl.drawArrays(gl.POINTS, 0, count);
      gl.endTransformFeedback();
      gl.bindBufferBase(gl.TRANSFORM_FEEDBACK_BUFFER, 0, null);
      gl.bindTransformFeedback(gl.TRANSFORM_FEEDBACK, null);
      gl.disable(gl.RASTERIZER_DISCARD);
      gl.disableVertexAttribArray(2);
      gl.disableVertexAttribArray(3);

      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.clearColor(0.0392, 0.0392, 0.0353, 1);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE);
      gl.useProgram(points.program);
      gl.bindVertexArray(to.array);
      gl.uniform1f(points.u.uAspect, s.aspect);
      gl.uniform1f(points.u.uFocal, s.focal);
      gl.uniform1f(points.u.uSize, s.size);
      gl.drawArrays(gl.POINTS, 0, count);
    },
    destroy() {},
  };
}
