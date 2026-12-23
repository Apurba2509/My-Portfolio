// Shaders for the hero's world. Units are CSS pixels: a point at z = 0 lands exactly where the page
// would draw it, so the 3D letters sit precisely on top of the real heading.

const COLORS = `
const vec3 INK = vec3(0.0392, 0.0392, 0.0353);
const vec3 BONE = vec3(0.933, 0.922, 0.890);
const vec3 TAXI = vec3(1.0, 0.8196, 0.0);
`;

// ── Letters and their pieces ─────────────────────────────────────────────────
// Every body (a whole letter or one shard) has two texels: position + visibility, and a quaternion.
export const LETTER_VERTEX = `#version 300 es
precision highp sampler2D;
layout(location=0) in vec3 aPosition;
layout(location=1) in vec3 aNormal;
layout(location=2) in vec2 aInfo; // surface, body
uniform mat4 uViewProj;
uniform sampler2D uPoses;
uniform float uFloor, uMirror;
out vec3 vNormal;
out vec3 vWorld;
flat out float vSurface;
vec3 spin(vec4 q, vec3 v) { return v + 2.0 * cross(q.xyz, cross(q.xyz, v) + q.w * v); }
void main() {
  int body = int(aInfo.y + 0.5);
  vec4 place = texelFetch(uPoses, ivec2(0, body), 0);
  vec4 turn = texelFetch(uPoses, ivec2(1, body), 0);
  vec3 world = spin(turn, aPosition) + place.xyz;
  vNormal = spin(turn, aNormal);
  vWorld = world;
  vSurface = aInfo.x;
  if (uMirror > 0.5) world.y = 2.0 * uFloor - world.y;
  gl_Position = place.w > 0.5 ? uViewProj * vec4(world, 1.0) : vec4(2.0, 2.0, 2.0, 1.0);
}`;

export const LETTER_FRAGMENT = `#version 300 es
precision highp float;
in vec3 vNormal;
in vec3 vWorld;
flat in float vSurface;
uniform vec3 uEye;
uniform float uFloor, uMirror, uTall;
out vec4 outColor;
${COLORS}
void main() {
  if (uMirror > 0.5 && vWorld.y < uFloor) discard;
  vec3 n = normalize(vNormal);
  vec3 toEye = normalize(uEye - vWorld);
  vec3 lamp = normalize(vec3(-0.45, 0.75, 0.9));
  float lit = dot(n, lamp);
  vec3 color;
  if (vSurface < 0.5) {
    // Facing you it is exactly the page's bone; turned away it falls into shade.
    color = BONE * mix(0.66, 1.0, smoothstep(0.0, 0.96, abs(n.z)));
    float gloss = pow(max(dot(reflect(-toEye, n), lamp), 0.0), 26.0);
    color += (1.0 - color) * gloss * 0.8 * smoothstep(0.999, 0.97, n.z);
  } else {
    color = TAXI * (0.6 + 0.4 * smoothstep(-0.8, 0.9, lit));
  }
  if (uMirror > 0.5) {
    // The black floor holds a dim reflection that fades with depth.
    float depth = (vWorld.y - uFloor) / uTall;
    color = mix(INK, color, 0.26 * exp(-depth * 3.2));
  }
  outColor = vec4(color, 1.0);
}`;

// ── The sun behind the head ──────────────────────────────────────────────────
export const DISC_VERTEX = `#version 300 es
uniform mat4 uViewProj;
uniform vec4 uDisc; // centre, radius
out vec2 vAt;
void main() {
  vAt = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2.0 - 1.0;
  vAt *= 1.02;
  gl_Position = uViewProj * vec4(uDisc.xyz + vec3(vAt * uDisc.w, 0.0), 1.0);
}`;

export const DISC_FRAGMENT = `#version 300 es
precision highp float;
in vec2 vAt;
out vec4 outColor;
void main() {
  float d = length(vAt);
  float a = 1.0 - smoothstep(1.0 - fwidth(d), 1.0, d);
  outColor = vec4(vec3(1.0, 0.8196, 0.0) * a, a);
}`;

// ── The portrait, in relief ──────────────────────────────────────────────────
export const PORTRAIT_VERTEX = `#version 300 es
layout(location=0) in vec2 aUv; // y down, like the picture
uniform mat4 uViewProj;
uniform sampler2D uDepthMap;
uniform vec4 uFrame; // centre x, centre y, width, height
uniform vec3 uTurn;  // yaw, pitch, z of the picture plane
uniform float uBreath;
uniform vec2 uLevel; // up close: how flat the relief gets, and at what depth
out vec2 vUv;
void main() {
  vec2 map = texture(uDepthMap, aUv).rg; // how far it stands out, how much it turns with the head
  float z = mix(map.r * 0.36 * uFrame.z, uLevel.y, uLevel.x);
  float yaw = uTurn.x * (0.18 + 0.82 * map.g);
  float pitch = uTurn.y * (0.08 + 0.92 * map.g);
  vec2 p = (vec2(aUv.x, 1.0 - aUv.y) - 0.5) * uFrame.zw;
  float neck = -0.3 * uFrame.w;
  vec3 q = vec3(p.x * cos(yaw) + z * sin(yaw), p.y, z * cos(yaw) - p.x * sin(yaw));
  q.yz = vec2(neck + (q.y - neck) * cos(pitch) - q.z * sin(pitch), q.z * cos(pitch) + (q.y - neck) * sin(pitch));
  q.y += uBreath * (1.0 - map.g * 0.35);
  vUv = aUv;
  gl_Position = uViewProj * vec4(vec3(uFrame.xy, uTurn.z) + q, 1.0);
}`;

export const PORTRAIT_FRAGMENT = `#version 300 es
precision highp float;
in vec2 vUv;
uniform sampler2D uPicture, uEyes; // uEyes holds the two stencils of the eye openings
uniform vec4 uBoxes[2];  // eye openings: left, top, width, height
uniform vec4 uIrises[2]; // centre x, centre y, width, height
uniform float uLids[12]; // each opening's top and bottom edge as curves: 3 + 3 numbers per eye
uniform vec2 uGaze, uShut;
uniform float uBrow, uClose, uPupil, uIrisPixel, uFade;
out vec4 outColor;
${COLORS}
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
// The iris, drawn from maths so it is the same eye at every distance: dark above, amber below, fine
// streaks, one soft highlight. r runs from -0.5 to 0.5. scripts/bake-iris.py makes the flat hero's
// iris pictures from the same recipe; keep the two in step.
vec3 paintIris(vec2 r, float px) {
  vec2 p = r * 2.0;
  float d = length(p);
  vec2 ring = p / max(d, 0.0001);
  float streaks = noise(ring * 34.0 + d * 1.2) * 0.5 + noise(ring * 78.0 - d * 2.0) * 0.32 + noise(ring * 150.0 + d * 3.0) * 0.18;
  float low = smoothstep(-0.85, 0.75, p.y);
  vec3 color = mix(vec3(0.215, 0.118, 0.090), vec3(0.655, 0.420, 0.130), low * low);
  color = mix(color, vec3(0.300, 0.150, 0.075), smoothstep(0.62, 1.0, d) * low * 0.8);
  color *= 0.80 + 0.40 * mix(0.5, streaks, smoothstep(0.52, 0.68, d) * (0.45 + 0.55 * low));
  color *= mix(1.0, 0.34, smoothstep(0.86, 1.0, d));
  // The pupil, with a dim reflection of the sky in its upper half.
  float soft = mix(0.022, 0.004, uClose); // Edges tighten as you get close.
  float pupil = smoothstep(uPupil + soft + px, uPupil - soft - px, d);
  float sky = smoothstep(0.03 + px, -0.05 - px, p.y) * smoothstep(-0.62, -0.05, p.y);
  color = mix(color, mix(vec3(0.012, 0.022, 0.014), vec3(0.075, 0.085, 0.115), sky), pupil);
  float glint = smoothstep(0.175 + soft + px, 0.175 - soft - px, length(p - vec2(0.43, -0.40)));
  return mix(color, vec3(0.985), glint * 0.96);
}
void main() {
  // Surprise: the brows jump.
  float brow = exp(-pow((vUv.x - 0.39) / 0.09, 2.0) - pow((vUv.y - 0.365) / 0.035, 2.0)) + exp(-pow((vUv.x - 0.62) / 0.1, 2.0) - pow((vUv.y - 0.36) / 0.035, 2.0));
  vec4 c = texture(uPicture, vUv + vec2(0.0, uBrow * 0.02 * brow));
  for (int i = 0; i < 2; i++) {
    vec4 b = uBoxes[i], r = uIrises[i];
    vec2 q = (vUv - b.xy) / b.zw;
    if (q.x <= -0.1 || q.x >= 1.1 || q.y <= -0.35 || q.y >= 1.2) continue;
    float cellY = i == 0 ? 0.0 : 0.5;
    vec2 held = clamp(q, 0.004, 0.996);
    float open = texture(uEyes, vec2(held.x, cellY + held.y * 0.5)).a * step(0.0, q.x) * step(q.x, 1.0) * step(0.0, q.y) * step(q.y, 1.0);
    vec3 inside = c.rgb;
    vec3 skin = c.rgb;
    float px = uIrisPixel * r.z / b.z; // one screen pixel, in eye widths
    if (uClose > 0.0) {
      // Up close the lids are drawn as curves instead of enlarged from the picture.
      int k = i * 6;
      float top = (uLids[k] * q.x + uLids[k + 1]) * q.x + uLids[k + 2];
      float low = (uLids[k + 3] * q.x + uLids[k + 4]) * q.x + uLids[k + 5];
      float soft = px * 1.6 + 0.004;
      float sharp = smoothstep(top - soft, top + soft, q.y) * smoothstep(low + soft, low - soft, q.y);
      open = mix(open, sharp, uClose);
      vec3 white = mix(vec3(0.93, 0.92, 0.9), vec3(0.74, 0.7, 0.68), smoothstep(0.32, 0.62, length((q - vec2(0.5, 0.55)) * vec2(1.0, 0.62))));
      inside = mix(inside, white * mix(0.6, 1.0, smoothstep(0.0, 0.42, q.y - top)), uClose);
      // The dark lash line along the top.
      float lash = smoothstep(top - 0.115 - soft, top - 0.06, q.y) * smoothstep(top + soft, top - soft, q.y) * smoothstep(-0.09, 0.03, q.x) * smoothstep(1.07, 0.95, q.x);
      skin = mix(skin, vec3(0.175, 0.080, 0.055), lash * uClose);
    }
    vec2 e = (vUv - r.xy) / r.zw - uGaze;
    inside = mix(inside, paintIris(e, uIrisPixel * 2.0), smoothstep(0.5 + uIrisPixel * 0.7, 0.5 - uIrisPixel * 0.7, length(e)));
    inside *= mix(mix(0.72, 1.0, smoothstep(0.0, 0.4, q.y)), 1.0, uClose);
    float shut = i == 0 ? uShut.x : uShut.y;
    vec3 lid = mix(vec3(0.56, 0.3, 0.18), vec3(0.79, 0.51, 0.376), q.y);
    lid = mix(lid, vec3(0.16, 0.08, 0.04), smoothstep(shut - 0.1, shut - 0.02, q.y));
    inside = mix(inside, lid, smoothstep(shut + 0.02, shut - 0.02, q.y) * step(0.01, shut));
    c.rgb = mix(skin, inside, open);
  }
  // The cut edge at the bottom fades away behind the name.
  c *= mix(1.0 - clamp((vUv.y - 0.88) / 0.12, 0.0, 1.0), 1.0, uFade);
  outColor = c;
}`;

// ── The last thing drawn: darkness, and the zero at the bottom of the pupil ──
export const COVER_FRAGMENT = `#version 300 es
precision highp float;
in vec2 vUv;
uniform vec2 uSize;
uniform float uDark, uZero;
out vec4 outColor;
${COLORS}
void main() {
  float ring = 0.0;
  if (uZero > 0.0) {
    // The same zero, the same size and place, as the window in the next section.
    float unit = 1000.0 / max(uSize.x, uSize.y) / uZero;
    vec2 p = (vUv - 0.5) * uSize * unit;
    p.y -= clamp(p.y, -110.0, 110.0);
    float d = length(p);
    ring = smoothstep(120.0 + unit * 0.7, 120.0 - unit * 0.7, d) * smoothstep(55.0 - unit * 0.7, 55.0 + unit * 0.7, d);
  }
  float a = max(uDark, ring);
  outColor = vec4(mix(INK, BONE, ring) * a, a);
}`;
