// A ray-traced black hole for the Cosmic Scroll poster. Every pixel follows one light ray as gravity
// bends it around the hole (the Schwarzschild solution), so the disk's far side appears over the top
// and the grid of space behind it warps, the way it really would.
import { createProgram, fitCanvas, getGL, loopWhileVisible, SCREEN_VERTEX } from "./gl";

const FRAGMENT = `#version 300 es
precision highp float;
uniform vec2 uSize, uLook;
uniform float uTime, uFall;
out vec4 outColor;
const vec3 BONE = vec3(0.933, 0.922, 0.890);
const vec3 TAXI = vec3(1.0, 0.82, 0.0);

float hash(vec3 p) {
  p = fract(p * 0.1031);
  p += dot(p, p.zyx + 31.32);
  return fract((p.x + p.y) * p.z);
}
float noise(vec3 p) {
  vec3 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(mix(hash(i), hash(i + vec3(1, 0, 0)), f.x), mix(hash(i + vec3(0, 1, 0)), hash(i + vec3(1, 1, 0)), f.x), f.y),
    mix(mix(hash(i + vec3(0, 0, 1)), hash(i + vec3(1, 0, 1)), f.x), mix(hash(i + vec3(0, 1, 1)), hash(i + vec3(1, 1, 1)), f.x), f.y),
    f.z);
}
mat2 turn(float a) {
  float c = cos(a), s = sin(a);
  return mat2(c, s, -s, c);
}

// Gas orbits faster near the hole. Two copies fade in and out so the shear never winds up tight.
float gas(vec2 p, float r) {
  float speed = 7.0 / pow(r, 1.5);
  float sum = 0.0;
  for (int i = 0; i < 2; i++) {
    float life = fract(uTime * 0.09 + float(i) * 0.5);
    vec2 q = turn((life - 0.5) * 11.0 * speed) * p / r;
    float n = noise(vec3(q * 3.0, r * 3.1 + float(i) * 9.0)) * 0.6 + noise(vec3(q * 7.0, r * 8.0)) * 0.4;
    sum += n * (1.0 - abs(life * 2.0 - 1.0));
  }
  return sum;
}

void main() {
  vec2 uv = (gl_FragCoord.xy * 2.0 - uSize) / min(uSize.x, uSize.y);
  float away = mix(19.0, 11.5, uFall);
  vec3 p = vec3(0.0, 0.0, -away);
  vec3 v = normalize(vec3(uv * 0.46, 1.0));
  float tilt = -0.17 - uLook.y * 0.13 - uFall * 0.12;
  p.yz *= turn(tilt);
  v.yz *= turn(tilt);
  float swing = uLook.x * 0.35;
  p.xz *= turn(swing);
  v.xz *= turn(swing);
  p.xy *= turn(0.2);
  v.xy *= turn(0.2);

  vec3 momentum = cross(p, v);
  float h2 = dot(momentum, momentum);
  vec3 color = vec3(0.0);
  float clear = 1.0;
  float swallowed = 0.0;

  for (int i = 0; i < 110; i++) {
    float r2 = dot(p, p);
    float r = sqrt(r2);
    if (r < 1.0) {
      swallowed = 1.0;
      break;
    }
    if (r > 24.0 && dot(p, v) > 0.0) break;
    float stride = clamp(r * 0.095, 0.045, 1.1);
    vec3 before = p;
    v += -1.5 * h2 * p / (r2 * r2 * r) * stride;
    p += v * stride;

    if (before.y * p.y < 0.0) {
      vec3 hit = mix(before, p, before.y / (before.y - p.y));
      float d = length(hit.xz);
      if (d > 2.5 && d < 9.5) {
        float n = gas(hit.xz, d);
        float ring = smoothstep(2.5, 3.0, d) * smoothstep(9.5, 4.2, d);
        float dense = ring * smoothstep(0.12, 0.85, n + 0.42 * smoothstep(6.0, 2.8, d));
        // The side spinning towards you is brighter.
        vec3 flow = normalize(vec3(-hit.z, 0.0, hit.x));
        float beam = pow(1.0 - 0.4 * dot(flow, normalize(v)), 3.0);
        float heat = smoothstep(6.5, 2.6, d);
        vec3 tint = mix(vec3(1.0, 0.48, 0.02), mix(TAXI, vec3(1.0, 0.95, 0.82), heat), smoothstep(8.5, 4.4, d));
        color += clear * tint * dense * beam * (0.6 + 1.05 * heat);
        clear *= 1.0 - dense * 0.72;
      }
    }
  }

  if (swallowed < 0.5) {
    vec3 ray = normalize(v);
    vec2 sky = vec2(atan(ray.x, ray.z), asin(clamp(ray.y, -1.0, 1.0)));
    vec2 lines = sky * 5.6;
    vec2 near = abs(fract(lines) - 0.5);
    vec2 width = fwidth(lines);
    vec2 grid = 1.0 - smoothstep(width * 0.6, width * 1.7, 0.5 - near);
    grid *= 1.0 - smoothstep(0.12, 0.4, width);
    color += clear * BONE * max(grid.x, grid.y) * 0.15;
    vec3 cell = ray * 90.0;
    float star = step(0.9965, hash(floor(cell))) * smoothstep(0.5, 0.05, length(fract(cell) - 0.5));
    color += clear * BONE * star * 1.3;
  }
  color = 1.0 - exp(-color * 1.05);
  outColor = vec4(max(color, vec3(0.0196)), 1.0);
}`;

export function createBlackHole(canvas) {
  const gl = getGL(canvas, { antialias: false, alpha: false });
  if (!gl) throw new Error("WebGL2 is not available");
  const { program, u } = createProgram(gl, SCREEN_VERTEX, FRAGMENT);
  gl.bindVertexArray(gl.createVertexArray());
  gl.useProgram(program);
  const stopFit = fitCanvas(canvas, 1.5, (w, h) => gl.viewport(0, 0, w, h));
  gl.viewport(0, 0, canvas.width, canvas.height);

  const target = { x: 0, y: 0, fall: 0 };
  const now = { x: 0, y: 0, fall: 0 };
  const stopLoop = loopWhileVisible(canvas, (time, delta) => {
    const ease = 1 - Math.exp(-delta * 3);
    for (const key in now) now[key] += (target[key] - now[key]) * ease;
    gl.uniform2f(u.uSize, canvas.width, canvas.height);
    gl.uniform2f(u.uLook, now.x, now.y);
    gl.uniform1f(u.uFall, now.fall);
    gl.uniform1f(u.uTime, time % 2000);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  });

  return {
    look(x, y) {
      target.x = x;
      target.y = y;
    },
    fall(amount) {
      target.fall = amount;
    },
    destroy() {
      stopLoop();
      stopFit();
    },
  };
}
