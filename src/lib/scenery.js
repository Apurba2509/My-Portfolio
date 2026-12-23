// Commit City's building blocks: instanced boxes with lit windows, the pieces they break into, Howrah
// Bridge and the yellow taxi. The vector maths behind the camera is shared with the hero's world.

export const KIND = { building: 0, plain: 1, beam: 2, taxi: 3 };
export const TONE = { steel: 0, taxi: 1, bone: 2, lamp: 3, tail: 4, dark: 5, wall: 6 };
export const FLOATS = 11; // Numbers per box: position, size, rotation, kind, seed, tone, grow.

export const BOX_VERTEX = `#version 300 es
layout(location=0) in vec3 aCorner;
layout(location=1) in vec3 aNormal;
layout(location=2) in vec3 iPos;
layout(location=3) in vec3 iSize;
layout(location=4) in vec4 iLook; // rotation, kind, seed, tone
layout(location=5) in float iGrow;
uniform mat4 uViewProj;
uniform vec4 uCar; // x, z, then the cosine and sine of its heading
uniform vec3 uTaxi; // bounce, pitch, roll
uniform float uGrow; // how far down the street the buildings have risen
out vec3 vWorld;
out vec3 vLocal;
flat out vec3 vNormal;
flat out vec3 vSize;
flat out vec4 vLook;

void main() {
  vec3 size = iSize;
  if (iGrow > 0.5) {
    // Overshoots a little on the way up, like something popping out of the ground.
    float t = clamp((uGrow - iPos.x - iLook.z * 4.0) / 11.0, 0.0, 1.0) - 1.0;
    size.y *= max(0.0, 1.0 + 2.4 * t * t * t + 1.4 * t * t);
  }
  vec3 local = aCorner * size;
  vLocal = local + vec3(size.x, 0.0, size.z) * 0.5;
  vec3 normal = aNormal;
  if (iLook.y > 1.5 && iLook.y < 2.5) {
    local.y -= size.y * 0.5;
    float c = cos(iLook.x), s = sin(iLook.x);
    local.xy = mat2(c, s, -s, c) * local.xy;
    normal.xy = mat2(c, s, -s, c) * normal.xy;
  }
  vec3 world = local + iPos;
  if (iLook.y > 2.5) {
    // The body leans on its wheels, then the whole car turns.
    if (iPos.y > 0.2) world.y += uTaxi.x + world.x * uTaxi.y + world.z * uTaxi.z;
    mat2 turn = mat2(uCar.z, uCar.w, -uCar.w, uCar.z);
    world.xz = turn * world.xz + uCar.xy;
    normal.xz = turn * normal.xz;
  }
  vWorld = world;
  vNormal = normal;
  vSize = size;
  vLook = iLook;
  gl_Position = uViewProj * vec4(world, 1.0);
}`;

export const SHARED = `
const vec3 INK = vec3(0.039, 0.039, 0.035);
const vec3 BONE = vec3(0.933, 0.922, 0.890);
const vec3 TAXI = vec3(1.0, 0.82, 0.0);
uniform vec3 uSun;
uniform float uHaze;
float hash(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
// Distance haze: warm in the direction of the sun, black everywhere else.
vec3 haze(vec3 color, vec3 world, vec3 eye) {
  vec3 ray = world - eye;
  float d = length(ray);
  float toSun = pow(max(dot(ray / d, uSun), 0.0), 10.0);
  float amount = 1.0 - exp(-pow(d * uHaze, 2.2));
  return mix(color, INK + vec3(0.075, 0.049, 0.0) * toSun, amount);
}`;

// How a building or a plain part looks from outside, whether it's standing or lying in pieces.
const SURFACES = `
uniform float uTime;
// Light by direction: 1.1 facing back down the street, 0.5 facing the sun, 0.72 to the sides, 1 on top.
float shade(vec3 n) {
  float side = 0.72 + 0.3 * n.x + 0.08 * n.x * n.x;
  return n.y > 0.0 ? mix(side, 1.0, n.y * n.y) : mix(side, 0.4, n.y * n.y);
}
vec3 plain(float tone, float light, float up) {
  if (tone < 0.5) return vec3(0.4, 0.39, 0.355) * (0.3 + light * 0.8);
  if (tone < 1.5) return TAXI * (0.42 + light * 0.62);
  if (tone < 2.5) return BONE * (0.4 + light * 0.6);
  if (tone < 3.5) return vec3(1.0, 0.95, 0.72) * 1.15;
  if (tone < 4.5) return vec3(1.0, 0.22, 0.08);
  if (tone < 5.5) return vec3(0.05, 0.05, 0.055) + 0.12 * step(0.5, up);
  return vec3(0.07, 0.07, 0.065) * (0.5 + light);
}
vec3 facade(vec3 local, vec3 whole, vec3 n, float seed, float tone, float light) {
  bool roof = abs(n.y) > 0.5;
  vec3 wall = tone > 1.5 ? BONE : (tone > 0.5 ? TAXI : vec3(0.105, 0.105, 0.095));
  bool pale = tone > 0.5;
  vec3 color = wall * (pale ? mix(0.34, 1.0, light) : 0.55 + light * 0.75);

  vec2 face = roof ? local.xz : vec2(abs(n.x) > 0.5 ? local.z : local.x, local.y);
  vec2 span = roof ? whole.xz : vec2(abs(n.x) > 0.5 ? whole.z : whole.x, whole.y);
  if (!roof && span.y > 0.5) {
    vec2 grid = vec2(4.0, max(1.0, floor((span.y - 0.12) / 0.42)));
    vec2 cell = (face - vec2(0.12, 0.1)) / (span - vec2(0.24, 0.16)) * grid;
    vec2 id = floor(cell), f = fract(cell);
    float inside = step(0.0, cell.x) * step(cell.x, grid.x) * step(0.0, cell.y) * step(cell.y, grid.y);
    vec2 soft = fwidth(cell) * 0.75 + 0.001;
    vec2 pane = smoothstep(vec2(0.2) - soft, vec2(0.2) + soft, f) * (1.0 - smoothstep(vec2(0.8) - soft, vec2(0.8) + soft, f));
    float window = pane.x * pane.y * inside;
    float roll = hash(id + seed * 91.7 + n.xz * 13.0);
    float lit = step(pale ? 0.62 : 0.42, roll);
    // A few people are still up, switching lights on and off.
    lit = mix(lit, 1.0 - lit, step(0.93, hash(id * 3.1 + seed * 7.0 + floor(uTime * 0.35 + roll * 9.0))));
    vec3 glow = mix(TAXI, vec3(1.0, 0.93, 0.7), hash(id + 4.2)) * (0.7 + 0.5 * roll);
    vec3 dark = pale ? INK * 1.6 : vec3(0.03);
    color = mix(color, mix(dark, pale ? INK * 1.6 : glow, lit), window);
  }
  vec2 edge = min(face, span - face);
  float e = min(edge.x, edge.y);
  float line = 1.0 - smoothstep(0.0, fwidth(e) * 1.4 + 0.012, e);
  return mix(color, pale ? INK : BONE * 0.62, line * (pale ? 0.55 : 0.6));
}`;

export const BOX_FRAGMENT = `#version 300 es
precision highp float;
in vec3 vWorld;
in vec3 vLocal;
flat in vec3 vNormal;
flat in vec3 vSize;
flat in vec4 vLook;
uniform vec3 uEye;
uniform float uHover;
out vec4 outColor;
${SHARED}
${SURFACES}
void main() {
  float kind = vLook.y, tone = vLook.w;
  vec3 n = vNormal;
  float light = kind > 2.5 ? shade(n) : n.y > 0.5 ? 1.0 : (abs(n.z) > 0.5 ? 0.72 : (n.x > 0.0 ? 1.1 : 0.5));
  vec3 color;
  if (kind < 0.5) {
    color = facade(vLocal, vSize, n, vLook.z, tone, light);
    // The building under the pointer lights up.
    if (abs(uHover - vLook.x) < 0.5 && uHover > -0.5) color = mix(color, TAXI, tone > 0.5 ? 0.35 : 0.55) + 0.08;
  } else color = plain(tone, light, n.y);
  outColor = vec4(haze(color, vWorld, uEye), 1.0);
}`;

// A piece of something broken. It keeps its own patch of the facade, and it's coloured where it tore.
export const PIECE_VERTEX = `#version 300 es
layout(location=0) in vec3 aCorner;
layout(location=1) in vec3 aNormal;
layout(location=2) in vec3 iPos;
layout(location=3) in vec4 iTurn;
layout(location=4) in vec3 iSize;
layout(location=5) in vec3 iFrom;
layout(location=6) in vec3 iWhole;
layout(location=7) in vec4 iLook; // seed, tone, kind, scale
uniform mat4 uViewProj;
out vec3 vWorld;
out vec3 vLocal;
flat out vec3 vFace;
flat out vec3 vNormal;
flat out vec3 vWhole;
flat out vec4 vLook;
vec3 turned(vec3 v) { return v + 2.0 * cross(iTurn.xyz, cross(iTurn.xyz, v) + iTurn.w * v); }
void main() {
  vec3 at = (aCorner - vec3(0.0, 0.5, 0.0)) * iSize;
  vLocal = iFrom + at + iSize * 0.5;
  vWorld = vec3(iPos.x, iPos.y * iLook.w, iPos.z) + turned(at) * iLook.w;
  vFace = aNormal;
  vNormal = turned(aNormal);
  vWhole = iWhole;
  vLook = iLook;
  gl_Position = uViewProj * vec4(vWorld, 1.0);
}`;

export const PIECE_FRAGMENT = `#version 300 es
precision highp float;
in vec3 vWorld;
in vec3 vLocal;
flat in vec3 vFace;
flat in vec3 vNormal;
flat in vec3 vWhole;
flat in vec4 vLook;
uniform vec3 uEye;
out vec4 outColor;
${SHARED}
${SURFACES}
void main() {
  float light = shade(vNormal), tone = vLook.y;
  float depth = dot(mix(vLocal, vWhole - vLocal, step(0.0, vFace)), abs(vFace));
  vec3 color;
  if (vLook.z > 0.5) color = plain(tone, light, vNormal.y);
  else if (depth > 0.004) color = (tone > 0.5 && tone < 1.5 ? BONE : TAXI) * (0.3 + 0.7 * light);
  else color = facade(vLocal, vWhole, vFace, vLook.x, tone, light);
  outColor = vec4(haze(color, vWorld, uEye), 1.0);
}`;

// ── Vector and matrix helpers ────────────────────────────────────────────────
export function normalize(v) {
  const l = Math.hypot(...v) || 1;
  return v.map((n) => n / l);
}
export const sub = (a, b) => a.map((n, i) => n - b[i]);
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const lerp = (a, b, t) => a + (b - a) * t;
export const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));

export function viewProjection(eye, basis, fov, aspect, near = 0.3, far = 260) {
  const f = 1 / Math.tan(fov / 2);
  const { right: r, up: u, forward: w } = basis;
  const a = (far + near) / (near - far);
  const b = (2 * far * near) / (near - far);
  const t = [-dot(r, eye), -dot(u, eye), dot(w, eye)];
  const sx = f / aspect;
  return new Float32Array([
    r[0] * sx, u[0] * f, -w[0] * a, w[0],
    r[1] * sx, u[1] * f, -w[1] * a, w[1],
    r[2] * sx, u[2] * f, -w[2] * a, w[2],
    t[0] * sx, t[1] * f, t[2] * a + b, -t[2],
  ]);
}


// One unit cube: corner position and face normal, 36 vertices.
export const CUBE = (() => {
  const faces = [
    [[1, 0, 0], [0.5, 0, 0.5], [0.5, 0, -0.5], [0.5, 1, -0.5], [0.5, 1, 0.5]],
    [[-1, 0, 0], [-0.5, 0, -0.5], [-0.5, 0, 0.5], [-0.5, 1, 0.5], [-0.5, 1, -0.5]],
    [[0, 1, 0], [-0.5, 1, 0.5], [0.5, 1, 0.5], [0.5, 1, -0.5], [-0.5, 1, -0.5]],
    [[0, -1, 0], [-0.5, 0, -0.5], [0.5, 0, -0.5], [0.5, 0, 0.5], [-0.5, 0, 0.5]],
    [[0, 0, 1], [-0.5, 0, 0.5], [0.5, 0, 0.5], [0.5, 1, 0.5], [-0.5, 1, 0.5]],
    [[0, 0, -1], [0.5, 0, -0.5], [-0.5, 0, -0.5], [-0.5, 1, -0.5], [0.5, 1, -0.5]],
  ];
  return new Float32Array(faces.flatMap(([n, a, b, c, d]) => [a, b, c, a, c, d].flatMap((v) => [...v, ...n])));
})();

// Howrah Bridge: a cantilever truss with two tall towers, drawn as beams from x = `from` to x = `to`.
// `low` is the water level. `add` is a function that takes (position, size, options).
export function buildBridge(add, { from, to, low }) {
  const beam = (x1, y1, x2, y2, z, thick) => {
    const length = Math.hypot(x2 - x1, y2 - y1);
    add([(x1 + x2) / 2, (y1 + y2) / 2, z], [length, thick, thick], { rot: Math.atan2(y2 - y1, x2 - x1), kind: KIND.beam });
  };
  const span = to - from;
  const panels = 24;
  const profile = (u) => {
    const v = Math.min(u, 1 - u);
    if (v < 0.21) return lerp(1.5, 9, (v / 0.21) ** 1.35);
    return 3.6 + 5.4 * ((0.5 - v) / 0.29) ** 2;
  };
  for (const z of [-2.75, 2.75]) {
    for (let i = 0; i <= panels; i++) {
      const x = from + (span * i) / panels;
      const y = profile(i / panels);
      const tower = i === 5 || i === panels - 5;
      beam(x, tower ? low : -0.25, x, y, z, tower ? 0.34 : 0.1);
      if (i === panels) break;
      const x2 = from + (span * (i + 1)) / panels;
      const y2 = profile((i + 1) / panels);
      beam(x, y, x2, y2, z, 0.2);
      beam(x, -0.12, x2, -0.12, z, 0.22);
      if (i % 2) beam(x, 0, x2, y2, z, 0.09);
      else beam(x, y, x2, 0, z, 0.09);
      if (Math.min(y, y2) > 5) beam(x, y * 0.5, x2, y2 * 0.5, z, 0.08);
    }
  }
  for (let i = 2; i <= panels - 2; i++) {
    const y = profile(i / panels);
    if (y > 3.2) add([from + (span * i) / panels, y - 0.06, 0], [0.12, 0.12, 5.5], { tone: TONE.steel });
  }
  for (const i of [5, panels - 5]) add([from + (span * i) / panels, low - 0.2, 0], [1.6, 1.4, 7.4], { tone: TONE.wall });
}

// A boxy yellow Ambassador taxi facing +x, 2.3 units long. Positions are relative to the car.
export function buildTaxi(add) {
  const car = (pos, size, tone) => add(pos, size, { kind: KIND.taxi, tone });
  car([0, 0.26, 0], [2.3, 0.4, 1.06], TONE.taxi);
  car([0.02, 0.3, 0], [2.32, 0.06, 1.08], TONE.dark);
  car([-0.12, 0.66, 0], [1.3, 0.3, 0.9], TONE.dark);
  car([-0.12, 0.94, 0], [1.14, 0.08, 0.92], TONE.taxi);
  for (const x of [-0.72, -0.12, 0.48]) car([x, 0.64, 0], [0.08, 0.32, 0.94], TONE.taxi);
  car([-0.12, 1.02, 0], [0.2, 0.16, 0.5], TONE.lamp);
  car([1.17, 0.24, 0], [0.08, 0.12, 1.04], TONE.bone);
  car([-1.17, 0.24, 0], [0.08, 0.12, 1.04], TONE.bone);
  for (const z of [-0.38, 0.38]) {
    car([1.15, 0.44, z], [0.06, 0.15, 0.18], TONE.lamp);
    car([-1.15, 0.42, z], [0.06, 0.13, 0.2], TONE.tail);
  }
  for (const x of [-0.7, 0.72]) {
    for (const z of [-0.5, 0.5]) {
      car([x, 0, z], [0.44, 0.44, 0.17], TONE.dark);
      car([x, 0.13, z], [0.18, 0.18, 0.19], TONE.bone);
    }
  }
}
