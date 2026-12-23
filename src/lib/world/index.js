// The hero's world: the name as solid letters, the portrait in relief and the sun behind it, laid
// exactly over the flat page. At rest you can't tell them apart. Then you touch it.
import { createPrograms, loopWhileVisible, SCREEN_VERTEX } from "../gl";
import { rng } from "../gsap";
import { clamp, cross, lerp, normalize, sub, viewProjection } from "../scenery";
import { play } from "../sound";
import { buildLetter, STRIDE } from "./letters";
import { COVER_FRAGMENT, DISC_FRAGMENT, DISC_VERTEX, LETTER_FRAGMENT, LETTER_VERTEX, PORTRAIT_FRAGMENT, PORTRAIT_VERTEX } from "./shaders";

const THICKNESS = 0.18; // Of the letters, as a share of their height.

const smooth = (a, b, v) => {
  const t = clamp((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
const expoOut = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : 1 - 2 ** (-10 * t));
// Eases in, overshoots a touch, and clicks into place.
const snap = (t) => {
  if (t <= 0) return 0;
  if (t >= 1) return 1;
  const u = t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2;
  return u + Math.sin(u * Math.PI) * 0.035 * t;
};

// Quaternions as [x, y, z, w].
const turnBy = (axis, angle) => {
  const s = Math.sin(angle / 2);
  return [axis[0] * s, axis[1] * s, axis[2] * s, Math.cos(angle / 2)];
};
const times = (a, b) => [
  a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
  a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
  a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
  a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
];
const rotate = (q, v) => {
  const t = cross(q, v).map((n) => n * 2);
  const c = cross(q, t);
  return [v[0] + q[3] * t[0] + c[0], v[1] + q[3] * t[1] + c[1], v[2] + q[3] * t[2] + c[2]];
};
const blend = (a, b, t) => {
  const sign = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3] < 0 ? -1 : 1;
  return normalize(a.map((n, i) => lerp(n, b[i] * sign, t)));
};

const loadImage = async (src) => {
  const image = new Image();
  image.src = src;
  await image.decode();
  return image;
};

// `layout()` reads the page: { letters, avatar: {x, y, w}, floor }, in pixels from the canvas's top
// left. `eyes` is where the picture's eyes are (see lib/eyes.js).
// `onFail` is called if drawing ever goes wrong, so the page can fall back to its flat version.
export async function createWorld(canvas, { layout, eyes, onFail }) {
  const gl = canvas.getContext("webgl2", { antialias: true, alpha: false, powerPreference: "high-performance", failIfMajorPerformanceCaveat: true });
  if (!gl) return null;

  const [programs, picture, depthMap, ...stencils] = await Promise.all([
    createPrograms(gl, {
      letters: [LETTER_VERTEX, LETTER_FRAGMENT],
      disc: [DISC_VERTEX, DISC_FRAGMENT],
      portrait: [PORTRAIT_VERTEX, PORTRAIT_FRAGMENT],
      cover: [SCREEN_VERTEX, COVER_FRAGMENT],
    }),
    loadImage("/img/avatar/base.webp"),
    loadImage("/img/avatar/depth.webp"),
    ...eyes.map(({ name }) => loadImage(`/img/avatar/eye-${name}.png`)),
  ]);

  // ── Textures ───────────────────────────────────────────────────────────────
  const texture = (source, { mipmap = false, premultiply = true } = {}) => {
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, premultiply);
    gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mipmap ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
    if (mipmap) {
      gl.generateMipmap(gl.TEXTURE_2D);
      const sharp = gl.getExtension("EXT_texture_filter_anisotropic");
      if (sharp) gl.texParameterf(gl.TEXTURE_2D, sharp.TEXTURE_MAX_ANISOTROPY_EXT, 8);
    }
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return t;
  };
  const eyeSheet = document.createElement("canvas");
  eyeSheet.width = 128;
  eyeSheet.height = 256;
  const eyeCtx = eyeSheet.getContext("2d");
  stencils.forEach((stencil, i) => eyeCtx.drawImage(stencil, 0, i * 128, 128, 128));
  const textures = { picture: texture(picture, { mipmap: true }), depth: texture(depthMap, { premultiply: false }), eyes: texture(eyeSheet) };
  const ratio = picture.width / picture.height;

  // How far the eye you fly into stands out from the picture plane, as a share of its width.
  const probe = document.createElement("canvas");
  probe.width = depthMap.width;
  probe.height = depthMap.height;
  const probeCtx = probe.getContext("2d", { willReadFrequently: true });
  probeCtx.drawImage(depthMap, 0, 0);
  const [irisX, irisY, irisSize] = eyes[0].iris.map((n) => n / 100);
  const eyeDepth = (probeCtx.getImageData(Math.round(irisX * probe.width), Math.round(irisY * probe.height), 1, 1).data[0] / 255) * 0.36;

  // ── Geometry ───────────────────────────────────────────────────────────────
  const attribute = (index, size, stride, offset) => {
    gl.enableVertexAttribArray(index);
    gl.vertexAttribPointer(index, size, gl.FLOAT, false, stride * 4, offset * 4);
  };
  const plain = gl.createVertexArray();

  // The portrait is a fine sheet that the depth map pushes into relief.
  const GRID = 120;
  const sheet = [];
  const triangles = [];
  for (let y = 0; y <= GRID; y++) for (let x = 0; x <= GRID; x++) sheet.push(x / GRID, y / GRID);
  for (let y = 0; y < GRID; y++)
    for (let x = 0; x < GRID; x++) {
      const i = y * (GRID + 1) + x;
      triangles.push(i, i + GRID + 1, i + 1, i + 1, i + GRID + 1, i + GRID + 2);
    }
  const sheetArray = gl.createVertexArray();
  gl.bindVertexArray(sheetArray);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(sheet), gl.STATIC_DRAW);
  attribute(0, 2, 2, 0);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(triangles), gl.STATIC_DRAW);

  const letterArray = gl.createVertexArray();
  const letterBuffer = gl.createBuffer();
  gl.bindVertexArray(letterArray);
  gl.bindBuffer(gl.ARRAY_BUFFER, letterBuffer);
  attribute(0, 3, STRIDE, 0);
  attribute(1, 3, STRIDE, 3);
  attribute(2, 2, STRIDE, 6);
  gl.bindVertexArray(null);
  const poseTexture = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, poseTexture);
  for (const key of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, key, gl.NEAREST);

  // ── Laying the world out over the page ─────────────────────────────────────
  let W = 1;
  let H = 1;
  let place = null;
  let name = null; // { letters, shards, poses }
  let guests = []; // The loader's digits, before they turn into the name.
  let camera = null;
  let detail = 1;

  const resize = () => {
    // One canvas pixel per screen pixel, short of anything a graphics card would struggle with.
    const dpr = Math.min(window.devicePixelRatio || 1, 2.5) * detail;
    const scale = Math.min(dpr, Math.sqrt(7e6 / (W * H)));
    canvas.width = Math.max(2, Math.round(W * scale));
    canvas.height = Math.max(2, Math.round(H * scale));
  };

  const arrange = (from = []) => {
    W = canvas.clientWidth;
    H = canvas.clientHeight;
    resize();
    const page = layout();
    const D = Math.max(W, H) * 1.15;
    const cap = page.letters[0].size * 0.686;
    const depth = cap * THICKNESS;
    const { x, y, w } = page.avatar;
    const h = w / ratio;
    const back = -w * 0.36 - depth - 24;
    // Whatever stands further back is made bigger, so it looks the size the page gives it.
    const deeper = (z) => (D - z) / D;
    const cx = x + w / 2 - W / 2;
    const cy = H / 2 - (y + h / 2);
    const portrait = { x: cx * deeper(back), y: cy * deeper(back), w: w * deeper(back), h: h * deeper(back), z: back };
    const sunZ = back - w * 0.12;
    const sun = { x: cx * deeper(sunZ), y: (H / 2 - y - w * 0.35) * deeper(sunZ), z: sunZ, r: w * 0.35 * deeper(sunZ) };
    const target = [portrait.x + (irisX - 0.5) * portrait.w, portrait.y + (0.5 - irisY) * portrait.h, back + eyeDepth * portrait.w];
    place = { D, cap, depth, portrait, sun, target, floor: H / 2 - page.floor, avatar: page.avatar, pupil: (irisSize * portrait.w) / 2, span: Math.max(W, H * 0.75) };

    // Fewer, larger pieces on small letters.
    const pieces = clamp(Math.round(cap / 14), 8, 15);
    let body = 0;
    const vertices = [];
    const ranges = { solid: [], broken: [] };
    const add = (list) => {
      const start = vertices.length / STRIDE;
      for (const n of list) vertices.push(n);
      return [start, list.length / STRIDE];
    };
    const shards = [];
    const make = (letter, i, parts) => {
      const built = buildLetter(letter, { depth: letter.size * 0.686 * THICKNESS, pieces: parts, seed: 31 + i * 7, body });
      const made = {
        home: [letter.x + built.center[0] - W / 2, H / 2 - letter.y + built.center[1], 0],
        body,
        yaw: 0, pitch: 0, lift: 0, vyaw: 0, vpitch: 0, vlift: 0,
        broken: false,
        shards: [],
        pose: { p: [0, 0, 0], q: [0, 0, 0, 1] },
        solid: add(built.solid),
        pieces: parts ? add(built.broken) : null,
      };
      built.shards.forEach((shard, k) => {
        const s = { at: [shard.at[0], shard.at[1], 0], size: shard.size, body: body + 1 + k, letter: made, p: [0, 0, 0], q: [0, 0, 0, 1], v: [0, 0, 0], w: [0, 0, 0], state: "home", wait: 0, t: 0, fall: 0, lag: 0, long: 0.95, from: null };
        made.shards.push(s);
        shards.push(s);
      });
      body += built.bodies;
      return made;
    };
    const letters = page.letters.map((letter, i) => make(letter, i, pieces));
    guests = from.map((letter, i) => make(letter, i + 40, 0));
    name = { letters, shards, poses: new Float32Array(body * 8), bodies: body, ranges };
    gl.bindBuffer(gl.ARRAY_BUFFER, letterBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(vertices), gl.STATIC_DRAW);
    gl.bindTexture(gl.TEXTURE_2D, poseTexture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, 2, body, 0, gl.RGBA, gl.FLOAT, null);
  };

  // ── State ──────────────────────────────────────────────────────────────────
  const pointer = { x: 0, y: 0, active: false, strength: 0, last: -99 };
  const head = { yaw: 0, pitch: 0, gazeX: 0, gazeY: 0, brow: 0, blinkAt: 2, wink: 0 };
  let clock = 0;
  let age = 100; // Seconds since the opening began; 100 means it's long over.
  let sinceHit = 100;
  let orbitSide = 1;
  let wave = { at: 2.2, x: 1e9 };
  let dive = 0;
  let diveNow = 0;
  const random = rng(77);
  const dice = () => random() * 2 - 1;

  // Where a point on the screen falls on the letters' plane.
  const onPlane = (px, py) => {
    if (!camera?.eye) return [px, py];
    const { eye, basis } = camera;
    const ray = basis.forward.map((n, k) => n + (basis.right[k] * px + basis.up[k] * py) / place.D);
    const t = -eye[2] / ray[2];
    return [eye[0] + ray[0] * t, eye[1] + ray[1] * t];
  };

  const restOf = (s) => {
    const { p, q } = s.letter.pose;
    const r = rotate(q, s.at);
    return [[p[0] + r[0], p[1] + r[1], p[2] + r[2]], q];
  };

  const shatter = (s, from, force, delay) => {
    if (s.state === "home") [s.p, s.q] = restOf(s);
    const away = normalize([s.p[0] - from[0] + dice() * place.cap * 0.25, s.p[1] - from[1] + dice() * place.cap * 0.25, place.cap * (0.75 + random() * 0.6)]);
    const speed = place.cap * (3.4 + random() * 4.2) * force;
    s.v = [away[0] * speed, away[1] * speed + place.cap * 1.7 * force, away[2] * speed * 1.15];
    s.w = [dice() * 9, dice() * 9, dice() * 7];
    s.wait = delay;
    s.t = 0;
    s.state = "waiting";
    s.fall = 1.15 + random() * 0.5;
    s.letter.broken = true;
  };

  const moveShard = (s, delta) => {
    if (s.state === "home" || s.state === "hidden") return;
    if (s.state === "waiting") {
      s.wait -= delta;
      if (s.wait > 0) return;
      s.state = "flying";
    }
    if (s.state === "flying") {
      s.fall -= delta;
      s.v[1] -= place.cap * 9.5 * delta;
      const drag = Math.exp(-0.55 * delta);
      for (let k = 0; k < 3; k++) {
        s.v[k] *= drag;
        s.p[k] += s.v[k] * delta;
      }
      const ground = place.floor + s.size * 0.42;
      if (s.p[1] < ground) {
        s.p[1] = ground;
        if (s.v[1] < 0) s.v[1] *= -0.38;
        s.v[0] *= 0.7;
        s.v[2] *= 0.7;
        s.w = s.w.map((n) => n * 0.6);
      }
      const speed = Math.hypot(...s.w);
      if (speed > 0.01) s.q = normalize(times(turnBy(s.w.map((n) => n / speed), speed * delta), s.q));
      if (s.fall <= 0) {
        s.state = "returning";
        s.t = 0;
        s.from = [[...s.p], [...s.q]];
        s.lag = random() * 0.35;
      }
      return;
    }
    // Returning: every piece finds its place and clicks in.
    s.t += delta;
    const t = snap((s.t - s.lag) / s.long);
    const [p, q] = restOf(s);
    const arc = Math.sin(clamp(t, 0, 1) * Math.PI) * place.cap * 0.35;
    s.p = s.from[0].map((n, k) => lerp(n, p[k], t) + (k === 2 ? arc : 0));
    s.q = blend(s.from[1], q, clamp(t, 0, 1));
    if (s.t - s.lag >= s.long) {
      s.state = "home";
      s.long = 0.95;
      const letter = s.letter;
      letter.vyaw += dice() * 0.5;
      if (letter.shards.every((other) => other.state === "home")) {
        letter.broken = false;
        letter.vpitch += 1.6;
        play("key");
      }
    }
  };

  const update = (delta) => {
    clock += delta;
    age += delta;
    sinceHit += delta;
    diveNow += (dive - diveNow) * (1 - Math.exp(-delta * 10));
    if (Math.abs(dive - diveNow) < 0.0003) diveNow = dive;
    pointer.strength += ((pointer.active ? 1 : 0) - pointer.strength) * (1 - Math.exp(-delta * 7));

    // Time all but stops just after an explosion, then catches up.
    const pace = sinceHit < 0.09 ? 1 : sinceHit < 1.05 ? lerp(0.5, 0.13, smooth(0.09, 0.3, sinceHit)) : lerp(0.13, 1.15, smooth(1.05, 1.7, sinceHit));
    const step = delta * pace;

    // Letters turn to face the pointer; the closest ones the most.
    const [hx, hy] = onPlane(pointer.x, pointer.y);
    const idle = clock - pointer.last > 3.5;
    if (idle && clock > wave.at && age > 4) wave = { at: clock + 6.5, x: -W * 0.62 };
    wave.x += delta * W * 0.95;
    name.letters.forEach((letter) => {
      const [x, y] = letter.home;
      const dx = (hx - x) / (place.cap * 1.05);
      const dy = (hy - y) / (place.cap * 1.05);
      const near = Math.exp(-(dx * dx + dy * dy) * 0.5) * pointer.strength * (idle ? 0 : 1);
      const crest = idle && age > 4 ? Math.exp(-(((wave.x - x) / (place.cap * 0.75)) ** 2)) : 0;
      const yaw = clamp(dx, -1.4, 1.4) * 0.62 * near + crest * 0.62;
      const pitch = clamp(-dy, -1.2, 1.2) * 0.42 * near;
      const lift = (near * 0.5 + crest * 0.42) * place.cap;
      letter.vyaw = (letter.vyaw + (yaw - letter.yaw) * 120 * delta) * Math.exp(-8.5 * delta);
      letter.vpitch = (letter.vpitch + (pitch - letter.pitch) * 120 * delta) * Math.exp(-8.5 * delta);
      letter.vlift = (letter.vlift + (lift - letter.lift) * 90 * delta) * Math.exp(-11 * delta);
      letter.yaw += letter.vyaw * delta;
      letter.pitch += letter.vpitch * delta;
      letter.lift += letter.vlift * delta;

      // Scrolling in: the letters swing open like doors around the point you're flying to.
      const part = smooth(0, 0.46, diveNow) ** 1.5;
      const from = [x - place.target[0] * 0.75, y - place.target[1] * 0.75];
      const far = Math.hypot(...from) || 1;
      const out = part * place.span * 1.15;
      letter.pose.p = [x + (from[0] / far) * out, y + (from[1] / far) * out * 0.75 - part * place.cap * 0.4, letter.lift + part * place.D * 0.45];
      const side = Math.sign(from[0]) || 1;
      letter.pose.q = times(turnBy([0, 1, 0], letter.yaw + part * side * 2.2), turnBy([1, 0, 0], letter.pitch + part * 0.9));
    });
    name.shards.forEach((s) => moveShard(s, step));

    // The head follows the eyes. With nobody around, he looks about on his own.
    const roam = smooth(0.6, 2.4, clock);
    const lookX = idle ? Math.sin(clock * 0.5) * W * 0.32 : pointer.x;
    const lookY = idle ? Math.sin(clock * 0.37) * H * 0.12 : pointer.y;
    const { portrait, D } = place;
    const seenAt = D / (D - portrait.z);
    const nx = Math.tanh((lookX - portrait.x * seenAt) / (Math.max(W, H * 0.8) * 0.22));
    const ny = Math.tanh(((portrait.y + portrait.h * 0.06) * seenAt - lookY) / (H * 0.3));
    const quick = 1 - Math.exp(-delta * 13);
    const lazy = 1 - Math.exp(-delta * 4.4);
    head.gazeX += (nx * 0.2 * roam - head.gazeX) * quick;
    head.gazeY += ((ny < 0 ? ny * 0.09 : ny * 0.085) * roam - head.gazeY) * quick;
    head.yaw += (nx * 0.3 * roam - head.yaw) * lazy;
    head.pitch += (ny * 0.17 * roam - head.pitch) * lazy;
    head.brow *= Math.exp(-delta * 1.6);
    if (clock > head.blinkAt) head.blinkAt = clock + 2 + Math.random() * 3.6;
    head.wink = Math.max(0, head.wink - delta);
  };

  const aimCamera = (delta) => {
    const { D, target, pupil } = place;
    camera ??= { yaw: 0, pitch: 0 };
    const near = 1 - smooth(0, 0.12, diveNow);
    const quiet = pointer.strength * near;
    const follow = 1 - Math.exp(-delta * 3.5);
    camera.yaw += (clamp(pointer.x / W, -0.5, 0.5) * 0.16 * quiet - camera.yaw) * follow;
    camera.pitch += (clamp(pointer.y / H, -0.5, 0.5) * 0.05 * quiet - camera.pitch) * follow;
    // While time stands still the camera circles the explosion.
    const circle = Math.sin(clamp(sinceHit / 2.5, 0, 1) * Math.PI) ** 2 * 0.3 * orbitSide * near;
    // The opening starts dead ahead, where the loader left off, and swings around the flying pieces.
    const opening = smooth(0, 0.7, age) * (1 - smooth(1.2, 3, age));
    const yaw = camera.yaw + circle - opening * 0.4 * near;
    const pitch = camera.pitch + Math.abs(circle) * 0.22 + opening * 0.07 * near;

    const reach = D - target[2];
    const closest = ((pupil * 0.55) / (Math.hypot(W, H) / 2)) * D * 0.94; // Where the pupil fills the view.
    const travel = clamp(diveNow / 0.86, 0, 1) ** 1.2;
    const distance = reach * (closest / reach) ** travel;
    const slide = (1 - smooth(0.02, 0.5, diveNow)) * (distance / reach);
    const eye = [
      target[0] * (1 - slide) + Math.sin(yaw) * D,
      target[1] * (1 - slide) + Math.sin(pitch) * D,
      diveNow > 0 ? target[2] + distance : Math.cos(yaw) * Math.cos(pitch) * D,
    ];
    const aim = [target[0] * (1 - slide), target[1] * (1 - slide), diveNow > 0 ? eye[2] - D : 0];
    const forward = normalize(sub(aim, eye));
    const right = normalize(cross(forward, [0, 1, 0]));
    const basis = { forward, right, up: cross(right, forward) };
    const iris = (pupil * D) / distance;
    const pixels = canvas.width / W;
    Object.assign(camera, {
      eye,
      basis,
      view: viewProjection(eye, basis, 2 * Math.atan(H / 2 / D), W / H, Math.max(0.5, distance * 0.04), D * 6),
      close: smooth(40, 150, iris),
      irisPixel: Math.min(0.2, 1 / (iris * 2 * pixels)),
    });
  };

  // ── Drawing ────────────────────────────────────────────────────────────────
  const writePoses = () => {
    const { poses } = name;
    const put = (body, p, q, visible) => {
      poses.set([p[0], p[1], p[2], visible ? 1 : 0, ...q], body * 8);
    };
    name.letters.forEach((l) => put(l.body, l.pose.p, l.pose.q, !l.broken));
    name.shards.forEach((s) => put(s.body, s.p, s.q, s.letter.broken && s.state !== "hidden"));
    guests.forEach((g) => put(g.body, g.home, [0, 0, 0, 1], true));
    name.shards.forEach((s) => {
      if (!s.letter.broken || s.state !== "home") return;
      const [p, q] = restOf(s);
      put(s.body, p, q, true);
    });
    gl.bindTexture(gl.TEXTURE_2D, poseTexture);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 2, name.bodies, gl.RGBA, gl.FLOAT, poses);
  };

  const drawLetters = (mirror) => {
    const { u } = programs.letters;
    gl.useProgram(programs.letters.program);
    gl.bindVertexArray(letterArray);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, poseTexture);
    gl.uniform1i(u.uPoses, 0);
    gl.uniformMatrix4fv(u.uViewProj, false, camera.view);
    gl.uniform3fv(u.uEye, camera.eye);
    gl.uniform1f(u.uFloor, place.floor);
    gl.uniform1f(u.uTall, place.cap);
    gl.uniform1f(u.uMirror, mirror ? 1 : 0);
    gl.enable(gl.CULL_FACE);
    gl.cullFace(mirror ? gl.FRONT : gl.BACK);
    [...name.letters, ...guests].forEach((l) => gl.drawArrays(gl.TRIANGLES, ...(l.broken ? l.pieces : l.solid)));
    gl.disable(gl.CULL_FACE);
  };

  const draw = (delta) => {
    if (!name) return;
    update(delta);
    if (diveNow >= 1) return; // The next section has taken over.
    aimCamera(delta);
    writePoses();
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clearColor(0.0392, 0.0392, 0.0353, 1);
    gl.disable(gl.BLEND);
    gl.enable(gl.DEPTH_TEST);
    gl.depthMask(true);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    const { portrait, sun } = place;

    if (diveNow < 0.4) {
      drawLetters(true);
      gl.clear(gl.DEPTH_BUFFER_BIT);
    }

    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    const rise = expoOut((age - 0.7) / 1.5);
    if (rise > 0) {
      const d = programs.disc.u;
      gl.useProgram(programs.disc.program);
      gl.bindVertexArray(plain);
      gl.uniformMatrix4fv(d.uViewProj, false, camera.view);
      gl.uniform4f(d.uDisc, sun.x, sun.y, sun.z, sun.r * rise);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }

    const arrive = expoOut((age - 0.95) / 1.7);
    if (arrive > 0) {
      const g = programs.portrait.u;
      gl.useProgram(programs.portrait.program);
      gl.bindVertexArray(sheetArray);
      [textures.picture, textures.depth, textures.eyes].forEach((t, i) => {
        gl.activeTexture(gl.TEXTURE0 + i);
        gl.bindTexture(gl.TEXTURE_2D, t);
      });
      gl.activeTexture(gl.TEXTURE0);
      gl.uniform1i(g.uPicture, 0);
      gl.uniform1i(g.uDepthMap, 1);
      gl.uniform1i(g.uEyes, 2);
      gl.uniformMatrix4fv(g.uViewProj, false, camera.view);
      const still = 1 - smooth(0.02, 0.28, diveNow);
      const awake = 1 - smooth(0.02, 0.18, diveNow);
      gl.uniform4f(g.uFrame, portrait.x, portrait.y - (1 - arrive) * portrait.h * 0.5, portrait.w, portrait.h);
      gl.uniform3f(g.uTurn, head.yaw * still - (1 - arrive) * 0.5, head.pitch * still, portrait.z);
      gl.uniform1f(g.uBreath, Math.sin(clock * 1.3) * portrait.h * 0.004 * still);
      gl.uniform2f(g.uLevel, smooth(0.25, 0.6, diveNow), eyeDepth * portrait.w);
      gl.uniform4fv(g["uBoxes[0]"], eyes.flatMap((e) => e.box.map((n) => n / 100)));
      gl.uniform4fv(g["uIrises[0]"], eyes.flatMap((e) => [e.iris[0] / 100, e.iris[1] / 100, e.iris[2] / 100, (e.iris[2] / 100) * ratio]));
      gl.uniform1fv(g["uLids[0]"], eyes.flatMap((e) => e.lids));
      gl.uniform2f(g.uGaze, head.gazeX * still, head.gazeY * still);
      const since = head.blinkAt - clock;
      const shut = since < 0.17 ? Math.sin((since / 0.17) * Math.PI) : 0;
      const winking = head.wink > 0 ? Math.min(1, Math.sin((head.wink / 0.45) * Math.PI) * 1.8) : 0;
      gl.uniform2f(g.uShut, shut * awake, Math.max(shut, winking) * awake);
      gl.uniform1f(g.uBrow, head.brow * still);
      gl.uniform1f(g.uClose, camera.close);
      gl.uniform1f(g.uIrisPixel, camera.irisPixel);
      gl.uniform1f(g.uPupil, 0.565);
      gl.uniform1f(g.uFade, smooth(0.05, 0.25, diveNow));
      gl.disable(gl.DEPTH_TEST);
      gl.drawElements(gl.TRIANGLES, triangles.length, gl.UNSIGNED_SHORT, 0);
      gl.enable(gl.DEPTH_TEST);
    }
    gl.disable(gl.BLEND);
    if (diveNow < 0.4) drawLetters(false);

    const fall = clamp((diveNow - 0.68) / 0.32, 0, 1);
    if (fall > 0) {
      const c = programs.cover.u;
      gl.enable(gl.BLEND);
      gl.disable(gl.DEPTH_TEST);
      gl.useProgram(programs.cover.program);
      gl.bindVertexArray(plain);
      gl.uniform2f(c.uSize, canvas.width, canvas.height);
      gl.uniform1f(c.uDark, smooth(0.84, 0.95, diveNow));
      gl.uniform1f(c.uZero, Math.max(0.003, fall ** 2.6));
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
    steady(delta);
  };

  // If this device really can't keep up, give up a little sharpness once. Never the other way round.
  let measured = 0;
  let slow = 0;
  const steady = (delta) => {
    if (detail < 1 || age < 5 || delta <= 0) return;
    slow += delta;
    if (++measured < 90) return;
    if (slow / measured > 1 / 32 && document.visibilityState === "visible" && window.matchMedia("(pointer: coarse)").matches) {
      detail = 0.7;
      resize();
    }
    slow = measured = 0;
  };

  arrange();
  draw(0); // The first frame exists before the canvas is ever shown.
  let resizing = 0;
  const observer = new ResizeObserver(() => {
    clearTimeout(resizing);
    resizing = setTimeout(() => {
      if (canvas.clientWidth === W && canvas.clientHeight === H) return;
      arrange();
      draw(0);
    }, 80);
  });
  observer.observe(canvas);
  let failed = false;
  const stopLoop = loopWhileVisible(canvas, (_, delta) => {
    if (failed || gl.isContextLost()) return;
    try {
      draw(delta);
    } catch (error) {
      failed = true;
      console.warn("World stopped:", error.message);
      onFail?.();
    }
  });

  return {
    // The name on the page changed size, so the letters have to be read again.
    refit() {
      arrange();
      draw(0);
    },
    // The digits in `from` crack, and their pieces fly together as the name.
    begin(from) {
      arrange(from);
      const spots = from.flatMap((letter, i) => {
        const built = buildLetter(letter, { depth: 1, pieces: 40, seed: 5 + i, body: 0 });
        return built.shards.map((s) => [letter.x + built.center[0] + s.at[0] - W / 2, H / 2 - letter.y + built.center[1] + s.at[1], 0]);
      });
      const order = name.shards.map((s) => [s, s.letter.home[0] + s.at[0] + dice() * W * 0.2]).sort((a, b) => a[1] - b[1]);
      spots.sort((a, b) => a[0] - b[0]);
      name.letters.forEach((letter) => (letter.broken = true));
      name.shards.forEach((s) => (s.state = "hidden"));
      age = -0.18;
      sinceHit = 100;
      clock = 0;
      wave.at = 6;
      head.blinkAt = 3.6; // Eyes open when he first appears.
      setTimeout(() => {
        guests = [];
        const middle = [spots.reduce((sum, p) => sum + p[0], 0) / spots.length, spots.reduce((sum, p) => sum + p[1], 0) / spots.length];
        order.forEach(([s], i) => {
          s.p = [...spots[Math.floor((i / order.length) * spots.length)]];
          s.q = turnBy(normalize([dice(), dice(), dice()]), random() * 0.5);
          shatter(s, [middle[0], middle[1] - place.cap * 0.6], 1.05, 0);
          s.fall = 0.24 + random() * 0.18;
          s.long = 1.05 + random() * 0.3;
        });
        sinceHit = 0.3;
        orbitSide = 0;
        play("burst");
      }, 180);
      draw(0); // Right now, so there's never an empty frame between the loader and this.
    },
    // x and y in page pixels from the canvas's top left.
    point(x, y) {
      pointer.x = x - W / 2;
      pointer.y = H / 2 - y;
      pointer.active = true;
      pointer.last = clock;
    },
    leave() {
      pointer.active = false;
    },
    // Shatters the letters around a point. `reach` is in letter heights. On the face you get a wink.
    hit(x, y, reach = 1.7) {
      if (diveNow > 0.05) return;
      const [px, py] = onPlane(x - W / 2, H / 2 - y);
      const { x: ax, y: ay, w } = place.avatar;
      const onFace = Math.hypot((x - ax - w * 0.5) / (w * 0.27), (y - ay - w * 0.46) / (w * 0.42)) < 1;
      const top = Math.max(...name.letters.map((l) => l.home[1])) + place.cap * 0.5;
      if (onFace && py > top) {
        head.wink = 0.45;
        play("open");
        return;
      }
      let struck = false;
      name.shards.forEach((s) => {
        const [p] = s.state === "home" ? restOf(s) : [s.p];
        const d = Math.hypot(p[0] - px, p[1] - py) / place.cap;
        if (d > reach) return;
        struck = true;
        shatter(s, [px, py], 0.55 + 0.6 * (1 - d / reach), d * 0.02);
      });
      // Letters further out only feel the shock.
      name.letters.forEach((l) => {
        const d = (l.home[0] - px) / place.cap;
        l.vyaw += clamp(6 / d, -7, 7);
        l.vlift -= (place.cap * 2) / (1 + Math.abs(d));
      });
      if (!struck) return;
      sinceHit = 0;
      orbitSide = px < 0 ? 1 : -1;
      head.brow = 1;
      play("burst");
    },
    // 0 is the hero as you find it; 1 is through the pupil.
    setDive(value) {
      dive = value;
    },
    destroy() {
      stopLoop();
      observer.disconnect();
      clearTimeout(resizing);
    },
  };
}
