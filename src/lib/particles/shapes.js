// Point clouds the stack sculpture is made of. Each function returns one random point on its shape,
// in a space of roughly -1 to 1. Order matches SHAPES, which is also the scroll order.
import { rng } from "../gsap";

const TAU = Math.PI * 2;
let random = rng(1);
const between = (a, b) => a + (b - a) * random();
const pickFrom = (list) => list[Math.floor(random() * list.length)];

// A point on the outline of a rounded rectangle.
function roundedRect(w, h, r) {
  const straight = 2 * (w + h - 4 * r);
  const length = straight + TAU * r;
  let t = random() * length;
  const sides = [
    [-w / 2 + r, h / 2, 1, 0, w - 2 * r],
    [w / 2, h / 2 - r, 0, -1, h - 2 * r],
    [w / 2 - r, -h / 2, -1, 0, w - 2 * r],
    [-w / 2, -h / 2 + r, 0, 1, h - 2 * r],
  ];
  for (const [x, y, dx, dy, side] of sides) {
    if (t < side) return [x + dx * t, y + dy * t];
    t -= side;
  }
  const corner = Math.floor(t / ((TAU * r) / 4)) % 4;
  const angle = (t / r) % (TAU / 4);
  const [cx, cy, start] = [
    [w / 2 - r, h / 2 - r, 0],
    [-w / 2 + r, h / 2 - r, TAU / 4],
    [-w / 2 + r, -h / 2 + r, TAU / 2],
    [w / 2 - r, -h / 2 + r, (3 * TAU) / 4],
  ][corner];
  return [cx + Math.cos(start + angle) * r, cy + Math.sin(start + angle) * r];
}

// Filled areas snap to a fine grid, which reads as a screen instead of as dust.
const filled = (x, y, w, h, z, cell = 0.021) => [
  x + Math.round(between(-w / 2, w / 2) / cell) * cell,
  y + Math.round(between(-h / 2, h / 2) / cell) * cell,
  z + between(-0.004, 0.004),
];

// The tall, heavy zero the page starts from.
function zero() {
  const [w, h, tube] = [0.86, 1.74, 0.17];
  const r = w / 2;
  let t = random() * (2 * (h - w) + TAU * r);
  let x, y, nx, ny;
  const side = h - w;
  if (t < 2 * side) {
    const right = t < side;
    x = right ? r : -r;
    y = (right ? t : t - side) - side / 2;
    [nx, ny] = [right ? 1 : -1, 0];
  } else {
    const angle = (t - 2 * side) / r;
    [nx, ny] = [Math.cos(angle), Math.sin(angle)];
    x = nx * r;
    y = ny * r + (ny > 0 ? side / 2 : -side / 2);
  }
  const spin = random() * TAU;
  const depth = tube * (random() < 0.8 ? 1 : Math.sqrt(random()));
  return [x + nx * Math.cos(spin) * depth, y + ny * Math.cos(spin) * depth, Math.sin(spin) * depth * 1.25];
}

// Build: a phone, pulled apart into the layers of its interface.
function phone() {
  const roll = random();
  if (roll < 0.3) {
    const [x, y] = roundedRect(0.98, 1.92, 0.17);
    return [x, y, between(-0.34, -0.2)];
  }
  if (roll < 0.36) return filled(0, 0, 0.9, 1.84, -0.34, 0.06);
  if (roll < 0.46) {
    const [x, y] = roundedRect(0.88, 1.8, 0.13);
    return [x, y, -0.06];
  }
  if (roll < 0.5) return filled(0, 0.83, 0.24, 0.045, -0.06);
  if (roll < 0.56) return filled(-0.14, 0.64, 0.46, 0.09, 0.12);
  if (roll < 0.6) {
    const angle = random() * TAU;
    return [0.31 + Math.cos(angle) * 0.065, 0.64 + Math.sin(angle) * 0.065, 0.12];
  }
  if (roll < 0.76) {
    // A chart card, floating closest to you.
    if (random() < 0.4) {
      const [x, y] = roundedRect(0.8, 0.46, 0.06);
      return [x, y + 0.27, 0.42];
    }
    const bar = Math.floor(random() * 7);
    const height = [0.1, 0.16, 0.13, 0.22, 0.19, 0.28, 0.34][bar];
    return filled(-0.3 + bar * 0.1, 0.08 + height / 2, 0.055, height, 0.42);
  }
  if (roll < 0.92) {
    const row = Math.floor(random() * 3);
    const y = -0.14 - row * 0.2;
    if (random() < 0.3) return filled(-0.31, y, 0.12, 0.12, 0.24);
    return random() < 0.6 ? filled(0.06, y + 0.03, 0.5, 0.04, 0.24) : filled(-0.02, y - 0.04, 0.34, 0.025, 0.24);
  }
  return filled(-0.27 + Math.floor(random() * 4) * 0.18, -0.77, 0.07, 0.07, 0.1);
}

// Ship: a cloud streaming down into a stack of servers.
const PUFFS = [
  [0, 0.52, 0, 0.42],
  [-0.44, 0.36, 0.04, 0.3],
  [0.46, 0.38, -0.02, 0.32],
  [-0.2, 0.36, 0.26, 0.28],
  [0.22, 0.34, -0.26, 0.29],
  [-0.76, 0.26, 0, 0.18],
  [0.8, 0.27, 0.02, 0.19],
];
// Bigger puffs get more particles, so the surface is evenly covered.
const PUFF_PICKS = PUFFS.flatMap((puff) => Array(Math.round(puff[3] ** 2 * 200)).fill(puff));
function cloud() {
  const roll = random();
  if (roll < 0.66) {
    for (let attempt = 0; attempt < 24; attempt++) {
      const [cx, cy, cz, r] = pickFrom(PUFF_PICKS);
      const u = random() * 2 - 1;
      const a = random() * TAU;
      const s = Math.sqrt(1 - u * u);
      const p = [cx + r * s * Math.cos(a), Math.max(0.12, cy + r * u), cz + r * s * Math.sin(a)];
      const hidden = PUFFS.some(([x, y, z, q]) => Math.hypot(p[0] - x, p[1] - y, p[2] - z) < q - 0.004);
      if (!hidden) return p;
    }
    return [0, 0.94, 0];
  }
  if (roll < 0.8) {
    const line = Math.floor(random() * 13);
    const angle = line * 2.4;
    const reach = 0.12 + (line / 13) * 0.42;
    const y = Math.round(between(-0.42, 0.1) / 0.035) * 0.035;
    return [Math.cos(angle) * reach, y, Math.sin(angle) * reach * 0.7];
  }
  const shelf = Math.floor(random() * 3);
  const y = -0.52 - shelf * 0.19;
  if (random() < 0.62) {
    const [x, z] = roundedRect(1.24, 0.72, 0.1);
    return [x, y + pickFrom([0.055, -0.055]), z];
  }
  if (random() < 0.4) return [-0.5 + Math.floor(random() * 5) * 0.075, y + between(-0.012, 0.012), 0.365];
  const [x, z] = roundedRect(1.24, 0.72, 0.1);
  return [x, y + between(-0.055, 0.055), z];
}

// Tinker: a processor with its pins and traces.
function chip() {
  const roll = random();
  if (roll < 0.2) {
    const [x, y] = roundedRect(1.36, 1.36, 0.08);
    return [x, y, between(-0.07, 0.07)];
  }
  if (roll < 0.3) return filled(0, 0, 1.3, 1.3, 0.07, 0.055);
  if (roll < 0.52) {
    // Pins on all four sides, nine each, stepping down like real ones.
    const n = (Math.floor(random() * 9) - 4) * 0.14;
    const out = between(0.68, 0.96);
    const [a, b] = [n + between(-0.022, 0.022), out];
    const z = out > 0.8 ? -0.12 : 0;
    const side = Math.floor(random() * 4);
    return [[a, b, z], [a, -b, z], [b, a, z], [-b, a, z]][side];
  }
  if (roll < 0.74) {
    // Traces run straight out from the die, then turn 45 degrees towards a pin.
    const n = Math.floor(random() * 7) - 3;
    const start = n * 0.075;
    const t = random();
    const bend = 0.45;
    const out = 0.3 + t * 0.36;
    const across = t < bend ? start : start + (t - bend) * 0.36 * Math.sign(n) * Math.min(1, Math.abs(n) * 0.75);
    const side = Math.floor(random() * 4);
    return [[across, out, 0.09], [across, -out, 0.09], [out, across, 0.09], [-out, across, 0.09]][side];
  }
  if (roll < 0.84) {
    const [x, y] = roundedRect(0.6, 0.6, 0.04);
    return [x, y, between(0.07, 0.2)];
  }
  // The die spells out what everything here runs on.
  if (random() < 0.5) return filled(0, 0, 0.54, 0.54, 0.2, 0.034);
  if (random() < 0.5) {
    const [x, y] = roundedRect(0.15, 0.3, 0.07);
    return [x - 0.11, y, 0.25];
  }
  return random() < 0.75 ? filled(0.12, 0, 0.035, 0.3, 0.25, 0.012) : filled(0.085, 0.12, 0.06, 0.03, 0.25, 0.012);
}

export const SHAPES = [zero, phone, cloud, chip];

// Every shape's points one after the other: x, y, z and a per-particle random number.
export function buildTargets(count) {
  random = rng(2509);
  const out = new Float32Array(count * 4 * SHAPES.length);
  let o = 0;
  for (const shape of SHAPES) {
    for (let i = 0; i < count; i++) {
      const [x, y, z] = shape();
      out[o++] = x;
      out[o++] = y;
      out[o++] = z;
      out[o++] = random();
    }
  }
  return out;
}
