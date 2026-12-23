// The renderer behind Commit City: a year of GitHub activity as a street you drive down.
// Every building is one day. Weeks run along the avenue, weekdays make up its rows, and the
// buildings rise as the taxi reaches them. Everything is instanced boxes, drawn with plain WebGL2.
import { createPrograms, fitCanvas, getGL, loopWhileVisible, SCREEN_VERTEX } from "./gl";
import { rng } from "./gsap";
import { createDrive, PIECE_FLOATS } from "./drive";
import {
  BOX_FRAGMENT, BOX_VERTEX, buildBridge, buildTaxi, clamp, cross, CUBE, FLOATS, KIND, lerp, normalize, PIECE_FRAGMENT, PIECE_VERTEX, SHARED, sub, TONE,
  viewProjection,
} from "./scenery";

const PITCH = 2.4; // Distance between neighbouring days.
const ROAD = 1.9; // Half the road's width.
const BANK = -4; // Where the bridge meets the city.
const BRIDGE = -38;
const RIVER = -2.8; // Water level.
const START = BRIDGE + 5;
const LANE = 0.86; // The taxi keeps left of the oncoming traffic it never meets.
const LAMPS = 4.8; // Distance between street lamps.
const EDGE = 25; // How far the land goes on either side when you're the one driving.
const SUN = normalize([1, 0.1, 0]);
const MONTHS = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];
const DAY = 86400000;

// Sunday to Tuesday stand on the left of the road, Wednesday to Saturday on the right.
const rowZ = (day) => (day < 3 ? -(ROAD + 1.75 + (2 - day) * PITCH) : ROAD + 1.75 + (day - 3) * PITCH);


const GROUND_VERTEX = `#version 300 es
layout(location=0) in vec3 aPos;
uniform mat4 uViewProj;
out vec3 vWorld;
void main() {
  vWorld = aPos;
  gl_Position = uViewProj * vec4(aPos, 1.0);
}`;

const GROUND_FRAGMENT = `#version 300 es
precision highp float;
in vec3 vWorld;
uniform vec3 uEye;
uniform float uTime;
uniform vec4 uCar; // x, z, then the cosine and sine of its heading
uniform uvec2 uLampsOut; // one bit per broken street lamp, left and right
uniform float uEnd;
out vec4 outColor;
${SHARED}
float stroke(float d, float w) {
  float a = fwidth(d);
  return 1.0 - smoothstep(w, w + a * 1.3, abs(d));
}
void main() {
  vec3 p = vWorld;
  vec3 ray = normalize(p - uEye);
  vec3 color;
  if (p.y < -1.0) {
    // The Hooghly at dusk: ripples that catch the sun.
    vec2 q = p.xz * vec2(1.5, 0.55);
    float a = noise(q + vec2(uTime * 0.5, uTime * 0.14)) - 0.5;
    float b = noise(q * 2.7 - vec2(uTime * 0.7, uTime * 0.2)) - 0.5;
    vec3 n = normalize(vec3(a * 0.34 + b * 0.22, 1.0, a * 0.2 - b * 0.16));
    vec3 r = reflect(ray, n);
    float spark = pow(max(dot(r, uSun), 0.0), 42.0);
    color = INK * 0.8 + vec3(0.018, 0.02, 0.022) + TAXI * spark * 0.95 + BONE * pow(max(b + a, 0.0), 3.0) * 0.25;
  } else {
    float road = step(abs(p.z), ${ROAD.toFixed(1)});
    float city = step(${BANK.toFixed(1)}, p.x) * step(p.x, uEnd);
    color = mix(vec3(0.045, 0.045, 0.041), vec3(0.082, 0.082, 0.077), road);

    // Lots: an empty one is a day with no commits.
    float lane = abs(p.z) - ${(ROAD + 1.75).toFixed(2)};
    vec2 lot = vec2(mod(p.x + ${(PITCH / 2).toFixed(2)}, ${PITCH.toFixed(2)}), mod(lane + ${(PITCH / 2).toFixed(2)}, ${PITCH.toFixed(2)})) - ${(PITCH / 2).toFixed(2)};
    float rows = step(-${(PITCH / 2).toFixed(2)}, lane) * step(lane, p.z > 0.0 ? ${(3.5 * PITCH).toFixed(2)} : ${(2.5 * PITCH).toFixed(2)});
    float box = max(abs(lot.x), abs(lot.y)) - 0.92;
    color += BONE * stroke(box, 0.008) * 0.2 * rows * city;

    // Road paint.
    color = mix(color, BONE * 0.8, stroke(abs(p.z) - ${(ROAD - 0.06).toFixed(2)}, 0.025) * 0.55);
    float dash = step(mod(p.x, 2.4), 1.25);
    color = mix(color, TAXI, stroke(p.z, 0.035) * dash * 0.75);

    // Street lamps every other week, on both sides.
    vec2 lamp = vec2(mod(p.x + 2.4, 4.8) - 2.4, abs(p.z) - 2.15);
    uint out_ = (p.z < 0.0 ? uLampsOut.x : uLampsOut.y) >> uint(clamp((p.x + 2.4) / 4.8, 0.0, 31.0));
    color += TAXI * vec3(1.0, 0.86, 0.6) * exp(-dot(lamp, lamp) * 0.75) * 0.3 * city * float(1u - (out_ & 1u));

    // Headlights, and the shadow under the car.
    vec2 from = p.xz - uCar.xy;
    float ahead = dot(from, uCar.zw);
    float front = ahead - 1.2;
    float side = dot(from, vec2(-uCar.w, uCar.z));
    float spread = 0.2 + max(front, 0.0) * 0.12;
    float beam = exp(-pow((abs(side) - 0.34) / spread, 2.0)) * exp(-max(front, 0.0) * 0.2) * smoothstep(0.0, 0.5, front);
    color += vec3(1.0, 0.92, 0.66) * beam * 0.62;
    vec2 under = vec2(ahead / 1.35, side / 0.66);
    color *= 1.0 - 0.85 * smoothstep(1.0, 0.5, length(under));

    // The sun lays a smooth sheen along the road.
    vec3 r = reflect(ray, vec3(0.0, 1.0, 0.0));
    color += TAXI * pow(max(dot(r, uSun), 0.0), 26.0) * 0.3 * road;
  }
  outColor = vec4(haze(color, p, uEye), 1.0);
}`;

const SKY_FRAGMENT = `#version 300 es
precision highp float;
in vec2 vUv;
uniform vec3 uForward;
uniform vec3 uRight;
uniform vec3 uUp;
uniform vec2 uLens;
uniform float uTime;
out vec4 outColor;
${SHARED}
void main() {
  vec2 p = (vUv * 2.0 - 1.0) * uLens;
  vec3 ray = normalize(uForward + uRight * p.x + uUp * p.y);
  float angle = acos(clamp(dot(ray, uSun), -1.0, 1.0));
  vec3 color = INK;
  color += vec3(0.32, 0.2, 0.0) * exp(-angle * 5.0) * 0.5;
  vec2 grid = vec2(atan(ray.z, ray.x), ray.y) * 90.0;
  float star = step(0.985, hash(floor(grid))) * smoothstep(0.35, 0.0, length(fract(grid) - 0.5));
  color += BONE * star * smoothstep(0.08, 0.5, ray.y) * (0.45 + 0.4 * sin(uTime * 1.7 + hash(floor(grid)) * 60.0));
  float edge = fwidth(angle) * 1.2;
  color = mix(color, TAXI, 1.0 - smoothstep(0.17 - edge, 0.17 + edge, angle));
  outColor = vec4(color, 1.0);
}`;

const PAINT_VERTEX = `#version 300 es
layout(location=0) in vec4 aPos; // x, z, u, v
uniform mat4 uViewProj;
out vec2 vUv;
out vec3 vWorld;
void main() {
  vUv = aPos.zw;
  vWorld = vec3(aPos.x, 0.012, aPos.y);
  gl_Position = uViewProj * vec4(vWorld, 1.0);
}`;

const PAINT_FRAGMENT = `#version 300 es
precision highp float;
in vec2 vUv;
in vec3 vWorld;
uniform sampler2D uText;
uniform vec3 uEye;
out vec4 outColor;
${SHARED}
void main() {
  float ink = texture(uText, vUv).a;
  float fade = exp(-pow(distance(vWorld, uEye) * 0.024, 2.0));
  outColor = vec4(BONE, 1.0) * ink * fade * 0.92;
}`;

// ── Building the world ───────────────────────────────────────────────────────
export function readYear({ from, counts }) {
  const start = Date.parse(`${from}T00:00:00Z`);
  const max = Math.max(1, ...counts);
  const days = counts.map((count, i) => ({ count, date: new Date(start + i * DAY), week: Math.floor(i / 7), day: i % 7 }));
  let sum = 0;
  const weeks = [];
  days.forEach((d) => {
    sum += d.count;
    weeks[d.week] = { date: d.date, total: sum, count: (weeks[d.week]?.count ?? 0) + d.count };
  });
  return { days, weeks, max, total: sum, active: days.filter((d) => d.count).length };
}

function buildInstances(year) {
  const out = [];
  const buildings = [];
  const add = (pos, size, { rot = 0, kind = KIND.plain, seed = 0, tone = 0, grow = 0 } = {}) => {
    out.push(...pos, ...size, rot, kind, seed, tone, grow);
  };
  const random = rng(2509);

  for (const d of year.days) {
    if (!d.count) continue;
    const share = d.count / year.max;
    const width = 1.45 + random() * 0.35;
    const depth = 1.45 + random() * 0.35;
    const height = 0.95 + d.count * 0.62 + share * share * 3.4;
    const pos = [d.week * PITCH, 0, rowZ(d.day)];
    const tone = share >= 0.6 ? TONE.taxi : random() < 0.13 ? TONE.bone : 0;
    const id = buildings.length;
    const seed = random();
    // For buildings the rotation slot carries an id, so the shader can highlight the hovered one.
    add(pos, [width, height, depth], { rot: id, kind: KIND.building, seed, tone, grow: 1 });
    buildings.push({ ...d, pos, size: [width, height, depth], seed });
  }

  // Street lamps.
  const lamps = [];
  const end = year.weeks.length * PITCH;
  for (let x = 0; x < end; x += LAMPS) {
    for (const side of [-1, 1]) {
      const pole = { pos: [x, 0, side * 2.15], size: [0.07, 1.75, 0.07], tone: TONE.steel };
      const head = { pos: [x, 1.75, side * 2.0], size: [0.12, 0.08, 0.42], tone: TONE.lamp };
      lamps.push({ ...pole, head, side, slot: Math.round(x / LAMPS), first: out.length / FLOATS });
      add(pole.pos, pole.size, pole);
      add(head.pos, head.size, head);
    }
  }

  buildBridge(add, { from: BRIDGE, to: BANK, low: RIVER });
  // The embankment.
  add([BANK + 0.4, RIVER - 0.2, 0], [0.8, 2.97, 220], { tone: TONE.wall });

  buildTaxi(add);
  const count = out.length / FLOATS;

  // The barrier round the edge of the world is only there while you're driving.
  const rail = (x1, z1, x2, z2) => {
    const length = Math.hypot(x2 - x1, z2 - z1);
    const parts = Math.max(1, Math.round(length / 2.4));
    for (let i = 0; i < parts; i++) {
      const t = (i + 0.5) / parts;
      const long = length / parts;
      add([lerp(x1, x2, t), 0, lerp(z1, z2, t)], x1 === x2 ? [0.3, 0.42, long] : [long, 0.42, 0.3], { tone: i % 2 ? TONE.dark : TONE.taxi });
    }
  };
  const [near, far] = [BANK + 1.1, end + 22];
  for (const side of [-1, 1]) {
    rail(near, side * (EDGE + 0.3), far, side * (EDGE + 0.3));
    rail(near, side * 2.7, near, side * (EDGE + 0.3));
  }
  rail(far, -EDGE - 0.3, far, EDGE + 0.3);
  rail(BRIDGE + 0.4, -2.45, BRIDGE + 0.4, 2.45);

  return { data: new Float32Array(out), buildings, lamps, count, end };
}

// Month names painted on the road where each month begins.
function buildPaint(year) {
  const rows = [];
  year.days.forEach((d) => {
    if (d.date.getUTCDate() === 1) rows.push({ x: (d.week + d.day / 7) * PITCH, month: d.date.getUTCMonth() });
  });
  const size = 128;
  const width = 384;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = size * 12;
  const ctx = canvas.getContext("2d");
  if ("fontStretch" in ctx) ctx.fontStretch = "extra-condensed";
  ctx.font = `850 ${size * 1.18}px "Archivo Variable", "Arial Narrow", sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = "#fff";
  MONTHS.forEach((name, i) => {
    const measured = ctx.measureText(name).width;
    ctx.save();
    ctx.translate(width / 2, size * (i + 0.93));
    ctx.scale(Math.min(1.5, (width * 0.94) / measured), 1);
    ctx.fillText(name, 0, 0);
    ctx.restore();
  });

  const vertices = [];
  for (const { x, month } of rows) {
    const [x1, x2, z1, z2] = [x, x + 3.1, -ROAD + 0.32, ROAD - 0.32];
    const [top, bottom] = [month / 12, (month + 1) / 12];
    // Read from the driver's seat: further away is up, and right is +z.
    vertices.push(x1, z1, 0, bottom, x1, z2, 1, bottom, x2, z1, 0, top, x2, z1, 0, top, x1, z2, 1, bottom, x2, z2, 1, top);
  }
  return { canvas, vertices: new Float32Array(vertices) };
}


// ── Camera moves, as offsets from the taxi ───────────────────────────────────
const SHOTS = [
  { at: 0, eye: [-17, 2.4, 7.6], look: [9, 3.6, -1.2], fov: 40 },
  // Up and over the bridge, so the camera never flies through a beam.
  { at: 0.1, eye: [-20, 11.4, 4.4], look: [10, 4.4, -0.4], fov: 43 },
  { at: 0.21, eye: [-17, 10.2, 1.4], look: [12, 4.2, 0], fov: 44 },
  { at: 0.34, eye: [-8.6, 3.5, -0.5], look: [10, 2.1, 0.2], fov: 46 },
  { at: 0.6, eye: [-13.5, 6.6, 1.2], look: [12, 2.4, 0], fov: 44 },
  { at: 0.84, eye: [-18.5, 9.2, -1], look: [10, 4.2, 0.4], fov: 42 },
  { at: 1, eye: [-40, 15.5, 13], look: [-8, 9.4, -2.4], fov: 40 },
];

function shotAt(p) {
  let i = 0;
  while (i < SHOTS.length - 2 && p > SHOTS[i + 1].at) i++;
  const a = SHOTS[i];
  const b = SHOTS[i + 1];
  let t = clamp((p - a.at) / (b.at - a.at), 0, 1);
  t = t * t * (3 - 2 * t);
  return {
    eye: a.eye.map((n, k) => lerp(n, b.eye[k], t)),
    look: a.look.map((n, k) => lerp(n, b.look[k], t)),
    fov: lerp(a.fov, b.fov, t),
  };
}

// ── The scene ────────────────────────────────────────────────────────────────
export async function createCity(canvas, contributions, { onFrame } = {}) {
  const gl = getGL(canvas, { antialias: true, alpha: false });
  if (!gl) throw new Error("WebGL2 is not available");
  await document.fonts?.load('850 100px "Archivo Variable"', "JAN").catch(() => {});

  const programs = await createPrograms(gl, {
    boxes: [BOX_VERTEX, BOX_FRAGMENT],
    ground: [GROUND_VERTEX, GROUND_FRAGMENT],
    sky: [SCREEN_VERTEX, SKY_FRAGMENT],
    paint: [PAINT_VERTEX, PAINT_FRAGMENT],
    pieces: [PIECE_VERTEX, PIECE_FRAGMENT],
  });
  const { boxes, ground, sky, paint, pieces } = programs;
  // The sun and the haze are the same everywhere in this city.
  for (const { program, u } of Object.values(programs)) {
    gl.useProgram(program);
    gl.uniform3fv(u.uSun, SUN);
    gl.uniform1f(u.uHaze, 0.0165);
  }

  const attribute = (index, size, stride, offset, divisor = 0) => {
    gl.enableVertexAttribArray(index);
    gl.vertexAttribPointer(index, size, gl.FLOAT, false, stride * 4, offset * 4);
    if (divisor) gl.vertexAttribDivisor(index, divisor);
  };

  const boxArray = gl.createVertexArray();
  const cubeBuffer = gl.createBuffer();
  const instanceBuffer = gl.createBuffer();
  gl.bindVertexArray(boxArray);
  gl.bindBuffer(gl.ARRAY_BUFFER, cubeBuffer);
  gl.bufferData(gl.ARRAY_BUFFER, CUBE, gl.STATIC_DRAW);
  attribute(0, 3, 6, 0);
  attribute(1, 3, 6, 3);
  gl.bindBuffer(gl.ARRAY_BUFFER, instanceBuffer);
  attribute(2, 3, FLOATS, 0, 1);
  attribute(3, 3, FLOATS, 3, 1);
  attribute(4, 4, FLOATS, 6, 1);
  attribute(5, 1, FLOATS, 10, 1);

  const pieceArray = gl.createVertexArray();
  const pieceBuffer = gl.createBuffer();
  gl.bindVertexArray(pieceArray);
  gl.bindBuffer(gl.ARRAY_BUFFER, cubeBuffer);
  attribute(0, 3, 6, 0);
  attribute(1, 3, 6, 3);
  gl.bindBuffer(gl.ARRAY_BUFFER, pieceBuffer);
  [[3, 0], [4, 3], [3, 7], [3, 10], [3, 13], [4, 16]].forEach(([size, offset], i) => attribute(2 + i, size, PIECE_FLOATS, offset, 1));

  const quad = (x1, x2, z1, z2, y) => [x1, y, z1, x1, y, z2, x2, y, z1, x2, y, z1, x1, y, z2, x2, y, z2];
  const groundArray = gl.createVertexArray();
  gl.bindVertexArray(groundArray);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  const land = [...quad(BANK, 320, -160, 160, 0), ...quad(BRIDGE - 70, BANK, -2.45, 2.45, 0), ...quad(BRIDGE - 120, BANK, -160, 160, RIVER)];
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(land), gl.STATIC_DRAW);
  attribute(0, 3, 3, 0);

  const paintArray = gl.createVertexArray();
  const paintBuffer = gl.createBuffer();
  const paintTexture = gl.createTexture();
  gl.bindVertexArray(paintArray);
  gl.bindBuffer(gl.ARRAY_BUFFER, paintBuffer);
  attribute(0, 4, 4, 0);
  const empty = gl.createVertexArray();

  let year;
  let world;
  let paintCount = 0;
  let waiting = null; // Fresh numbers that arrived while someone was driving.
  let drive = null;
  const load = (next) => {
    if (drive) {
      waiting = next;
      return;
    }
    year = readYear(next);
    world = buildInstances(year);
    gl.bindBuffer(gl.ARRAY_BUFFER, instanceBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, world.data, gl.STATIC_DRAW);
    const road = buildPaint(year);
    paintCount = road.vertices.length / 4;
    gl.bindBuffer(gl.ARRAY_BUFFER, paintBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, road.vertices, gl.STATIC_DRAW);
    gl.bindTexture(gl.TEXTURE_2D, paintTexture);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, road.canvas);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    const aniso = gl.getExtension("EXT_texture_filter_anisotropic");
    if (aniso) gl.texParameterf(gl.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT, 8);
  };
  load(contributions);

  const stopFit = fitCanvas(canvas, 2, (w, h) => gl.viewport(0, 0, w, h));
  gl.viewport(0, 0, canvas.width, canvas.height);
  gl.enable(gl.DEPTH_TEST);
  gl.enable(gl.CULL_FACE);

  let progress = 0;
  let speed = 0;
  let taxiX = START;
  let hover = -1;
  let grown = 0;
  let rising = false; // The buildings are popping back up, so they lag behind the taxi for a moment.
  let chase = null;
  let handlers = {};
  const lampsOut = [0, 0];
  const pointer = { x: 0, y: 0, sx: 0, sy: 0 };
  let camera = null;

  const taxiTarget = () => lerp(START, (year.weeks.length - 1) * PITCH + 2.6, progress);

  // Which building is under the pointer: a ray against every building's box.
  const pick = () => {
    if (!camera) return -1;
    const { eye, basis, lens } = camera;
    const ray = basis.forward.map((n, k) => n + basis.right[k] * pointer.x * lens[0] + basis.up[k] * pointer.y * lens[1]);
    let best = Infinity;
    let found = -1;
    world.buildings.forEach((b, i) => {
      if (b.pos[0] > taxiX + 22) return;
      let near = 0;
      let far = Infinity;
      for (let k = 0; k < 3; k++) {
        const lo = k === 1 ? 0 : b.pos[k] - b.size[k] / 2;
        const hi = k === 1 ? b.size[1] : b.pos[k] + b.size[k] / 2;
        const t1 = (lo - eye[k]) / ray[k];
        const t2 = (hi - eye[k]) / ray[k];
        near = Math.max(near, Math.min(t1, t2));
        far = Math.min(far, Math.max(t1, t2));
      }
      if (near <= far && near < best) {
        best = near;
        found = i;
      }
    });
    return found;
  };

  // Zero-sized boxes vanish, so knocking something down is three numbers.
  const vanish = (index, count = 1) => {
    gl.bindBuffer(gl.ARRAY_BUFFER, instanceBuffer);
    for (let i = 0; i < count; i++) gl.bufferSubData(gl.ARRAY_BUFFER, ((index + i) * FLOATS + 3) * 4, new Float32Array(3));
  };
  const rebuild = () => {
    gl.bindBuffer(gl.ARRAY_BUFFER, instanceBuffer);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, world.data);
    lampsOut.fill(0);
    hover = -1;
    rising = true;
  };

  // How far back the camera can sit before a building gets in the way.
  const clearance = (from, back, height, reach) => {
    let room = reach;
    world.buildings.forEach((b, i) => {
      if (!drive.standing[i] || Math.abs(b.pos[0] - from.x) > reach + 2 || Math.abs(b.pos[2] - from.z) > reach + 2) return;
      for (let t = 1.6; t < room; t += 0.4) {
        const [x, y, z] = [from.x + back[0] * t, 1 + (height - 1) * (t / reach), from.z + back[1] * t];
        if (y < b.size[1] + 0.3 && Math.abs(x - b.pos[0]) < b.size[0] / 2 + 0.45 && Math.abs(z - b.pos[2]) < b.size[2] / 2 + 0.45) {
          room = t;
          return;
        }
      }
    });
    return room;
  };

  // The camera on a spring behind the car, for when you're the one driving.
  const follow = (time, delta, narrow) => {
    const { car } = drive;
    chase.age += delta;
    const settle = 1 - (1 - clamp(chase.age / 1.9, 0, 1)) ** 3;
    const turn = Math.atan2(Math.sin(car.yaw - chase.yaw), Math.cos(car.yaw - chase.yaw));
    chase.yaw += turn * (1 - Math.exp(-delta * 4.2));
    const back = [-Math.cos(chase.yaw), -Math.sin(chase.yaw)];
    const pace = clamp(car.speed / 19, 0, 1);
    const height = 3.1 + narrow * 1.1;
    const reach = (6 + pace * 1.3) * (1 + narrow * 0.35);
    const room = clearance(car, back, height, reach);
    chase.reach += (room - chase.reach) * (1 - Math.exp(-delta * (room < chase.reach ? 14 : 2.5)));
    const far = chase.reach + (1 - settle) * 13;
    const jolt = drive.shake;
    const wobble = (n) => Math.sin(time * n) * jolt;
    return {
      eye: [car.x + back[0] * far + wobble(61) * 0.5, height * (0.75 + 0.25 * (chase.reach / reach)) + (1 - settle) * 15 + wobble(53) * 0.5, car.z + back[1] * far + wobble(47) * 0.5],
      aim: [car.x - back[0] * 5, 1.15 + wobble(71) * 0.3, car.z - back[1] * 5],
      fov: ((52 + pace * 9 + narrow * 14) * Math.PI) / 180,
    };
  };

  const draw = (time, delta) => {
    const target = taxiTarget();
    const before = taxiX;
    taxiX += (target - taxiX) * (1 - Math.exp(-delta * 7));
    speed = lerp(speed, delta ? (taxiX - before) / delta : 0, 0.12);
    drive?.step(delta);
    const car = drive?.car;
    const heading = car ? [car.x, car.z, Math.cos(car.yaw), Math.sin(car.yaw)] : [taxiX, LANE, 1, 0];
    const front = drive ? world.end + 30 : taxiX + 27;
    grown = rising ? Math.min(front, grown + delta * 95) : front;
    if (grown >= front) rising = false;
    pointer.sx += (pointer.x - pointer.sx) * (1 - Math.exp(-delta * 3.5));
    pointer.sy += (pointer.y - pointer.sy) * (1 - Math.exp(-delta * 3.5));

    const aspect = canvas.width / canvas.height;
    const shot = shotAt(clamp((taxiX - START) / ((year.weeks.length - 1) * PITCH + 2.6 - START), 0, 1));
    // Tall screens see less to the sides, so step back and widen the lens.
    const narrow = clamp(1.25 - aspect, 0, 0.8);
    let fov = ((shot.fov + narrow * 22) * Math.PI) / 180;
    const back = 1 + narrow * 0.35;
    let eye = [taxiX + shot.eye[0] * back, shot.eye[1] * back + pointer.sy * -0.7, shot.eye[2] + pointer.sx * 1.5];
    let aim = [taxiX + shot.look[0], shot.look[1], shot.look[2] + pointer.sx * 0.5];
    if (drive) ({ eye, aim, fov } = follow(time, delta, narrow));
    const forward = normalize(sub(aim, eye));
    const right = normalize(cross(forward, [0, 1, 0]));
    const up = cross(right, forward);
    const basis = { forward, right, up };
    const viewProj = viewProjection(eye, basis, fov, aspect);
    const lens = [Math.tan(fov / 2) * aspect, Math.tan(fov / 2)];
    camera = { eye, basis, lens };

    gl.clear(gl.DEPTH_BUFFER_BIT | gl.COLOR_BUFFER_BIT);

    gl.depthMask(false);
    gl.disable(gl.DEPTH_TEST);
    gl.useProgram(sky.program);
    gl.bindVertexArray(empty);
    gl.uniform3fv(sky.u.uForward, forward);
    gl.uniform3fv(sky.u.uRight, right);
    gl.uniform3fv(sky.u.uUp, up);
    gl.uniform2fv(sky.u.uLens, lens);
    gl.uniform1f(sky.u.uTime, time);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.depthMask(true);
    gl.enable(gl.DEPTH_TEST);

    gl.useProgram(ground.program);
    gl.bindVertexArray(groundArray);
    gl.uniformMatrix4fv(ground.u.uViewProj, false, viewProj);
    gl.uniform3fv(ground.u.uEye, eye);
    gl.uniform1f(ground.u.uTime, time % 1000);
    gl.uniform4fv(ground.u.uCar, heading);
    gl.uniform2ui(ground.u.uLampsOut, lampsOut[0], lampsOut[1]);
    gl.uniform1f(ground.u.uEnd, year.weeks.length * PITCH - PITCH / 2);
    gl.disable(gl.CULL_FACE);
    gl.drawArrays(gl.TRIANGLES, 0, 18);

    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.useProgram(paint.program);
    gl.bindVertexArray(paintArray);
    gl.bindTexture(gl.TEXTURE_2D, paintTexture);
    gl.uniformMatrix4fv(paint.u.uViewProj, false, viewProj);
    gl.uniform3fv(paint.u.uEye, eye);
    gl.drawArrays(gl.TRIANGLES, 0, paintCount);
    gl.disable(gl.BLEND);
    gl.enable(gl.CULL_FACE);

    gl.useProgram(boxes.program);
    gl.bindVertexArray(boxArray);
    gl.uniformMatrix4fv(boxes.u.uViewProj, false, viewProj);
    gl.uniform3fv(boxes.u.uEye, eye);
    gl.uniform1f(boxes.u.uTime, time % 1000);
    const pace = Math.abs(car ? car.speed : speed);
    const bounce = 0.012 * Math.sin(time * 19) * Math.min(1, pace / 6);
    if (car) gl.uniform3f(boxes.u.uTaxi, bounce, clamp(car.pull * 0.0034, -0.075, 0.05), clamp(car.slip * -0.014, -0.11, 0.11));
    else gl.uniform3f(boxes.u.uTaxi, bounce, clamp(speed * -0.0011, -0.03, 0.03), 0);
    gl.uniform4fv(boxes.u.uCar, heading);
    gl.uniform1f(boxes.u.uGrow, grown);
    gl.uniform1f(boxes.u.uHover, hover);
    gl.drawArraysInstanced(gl.TRIANGLES, 0, 36, drive ? world.data.length / FLOATS : world.count);

    if (drive) {
      const count = drive.write();
      if (count) {
        gl.useProgram(pieces.program);
        gl.bindVertexArray(pieceArray);
        gl.bindBuffer(gl.ARRAY_BUFFER, pieceBuffer);
        gl.bufferData(gl.ARRAY_BUFFER, drive.buffer.subarray(0, count * PIECE_FLOATS), gl.DYNAMIC_DRAW);
        gl.uniformMatrix4fv(pieces.u.uViewProj, false, viewProj);
        gl.uniform3fv(pieces.u.uEye, eye);
        gl.uniform1f(pieces.u.uTime, time % 1000);
        gl.drawArraysInstanced(gl.TRIANGLES, 0, 36, count);
      }
      // Point out the last few, so nobody has to hunt for them.
      if (drive.left <= 8) {
        const away = (b) => Math.hypot(b.pos[0] - car.x, b.pos[2] - car.z);
        hover = world.buildings.reduce((best, b, i) => (drive.standing[i] && (best < 0 || away(b) < away(world.buildings[best])) ? i : best), -1);
      }
      handlers.onFrame?.({ delta, speed: car.speed });
      return;
    }

    const week = clamp(Math.floor((taxiX + PITCH / 2) / PITCH), -1, year.weeks.length - 1);
    onFrame?.({ week, year, speed, onBridge: taxiX < BANK });
  };

  let stopLoop = () => {};
  return {
    get year() {
      return year;
    },
    load,
    start() {
      stopLoop = loopWhileVisible(canvas, draw);
    },
    // One still frame at a point along the drive, for people who prefer reduced motion.
    still(p) {
      progress = p;
      taxiX = taxiTarget();
      draw(12, 0);
    },
    setProgress(p) {
      progress = p;
    },
    // Hands over the wheel. Returns the controls: { gas, brake, steer, slide }. Calling it again starts over.
    drive(next) {
      handlers = next;
      rebuild();
      grown = BANK;
      chase = { yaw: 0, reach: 6, age: 0 };
      drive = createDrive({
        buildings: world.buildings,
        lamps: world.lamps,
        edges: { bank: BANK + 2.6, end: world.end + 20.4, side: EDGE - 1.2, bridge: { from: BRIDGE + 2, side: 1.7 } },
        start: { x: BANK - 9, z: LANE },
        onSmash(building, i) {
          vanish(i);
          handlers.onSmash?.(building, drive.left);
        },
        onLamp({ first, side, slot }) {
          vanish(first, 2);
          lampsOut[side < 0 ? 0 : 1] |= 1 << slot;
        },
      });
      return drive.input;
    },
    // Takes the wheel back: the city stands up again and the taxi returns to where the page is.
    park() {
      if (!drive) return;
      drive = null;
      handlers = {};
      rebuild();
      grown = taxiX - 4;
      if (waiting) load(waiting);
      waiting = null;
    },
    // x and y run from -1 to 1 across the canvas. Returns the day under the pointer, if any.
    point(x, y) {
      if (drive) return null;
      pointer.x = x;
      pointer.y = y;
      hover = pick();
      return world.buildings[hover] ?? null;
    },
    leave() {
      pointer.x = 0;
      pointer.y = 0;
      hover = -1;
    },
    destroy() {
      stopLoop();
      stopFit();
    },
  };
}
