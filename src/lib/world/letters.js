// Turns text on the page into solid 3D letters with razor-sharp edges: reads where every letter
// sits, traces its real outline, gives it depth, and works out how it would crack.
import earcut from "earcut";
import { GLYPHS, UNITS } from "../glyphs";
import { rng } from "../gsap";

const ASCENT = 0.878; // Archivo's ascent, as a share of the font size.
export const STRIDE = 8; // Floats per vertex: position, normal, surface, body.
const FRONT = 0;
const SIDE = 1;

// Every visible letter inside `el`: { char, x, y, size }, with y on the baseline, in page pixels
// relative to `frame`.
export function readLetters(el, frame) {
  const origin = frame.getBoundingClientRect();
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  const range = document.createRange();
  const letters = [];
  while (walker.nextNode()) {
    const node = walker.currentNode;
    const size = parseFloat(getComputedStyle(node.parentElement).fontSize);
    [...node.data].forEach((raw, i) => {
      const char = raw.toUpperCase();
      if (!GLYPHS[char]) return;
      range.setStart(node, i);
      range.setEnd(node, i + 1);
      const box = range.getBoundingClientRect();
      if (box.width) letters.push({ char, size, x: box.left - origin.left, y: box.top - origin.top + size * ASCENT });
    });
  }
  return letters;
}

// The glyph's outline as closed loops of points, curves broken into short straight pieces.
function trace(char, scale) {
  const tokens = GLYPHS[char][1].match(/[MLHVQZ]|-?\d+/g);
  const loops = [];
  let loop = null;
  let command = "";
  let [x, y] = [0, 0];
  let i = 0;
  const next = () => Number(tokens[i++]);
  const put = () => loop.push([x * scale, y * scale]);
  while (i < tokens.length) {
    if (/[A-Z]/.test(tokens[i])) command = tokens[i++];
    if (command === "Z") continue;
    if (command === "M") {
      loop = [];
      loops.push(loop);
      [x, y] = [next(), next()];
      put();
      command = "L";
    } else if (command === "L") {
      [x, y] = [next(), next()];
      put();
    } else if (command === "H") {
      x = next();
      put();
    } else if (command === "V") {
      y = next();
      put();
    } else if (command === "Q") {
      const [x0, y0, cx, cy, x1, y1] = [x, y, next(), next(), next(), next()];
      const steps = Math.max(4, Math.min(14, Math.ceil(Math.sqrt(Math.hypot(x1 - x0, y1 - y0) * scale) * 0.9)));
      for (let s = 1; s <= steps; s++) {
        const t = s / steps;
        const u = 1 - t;
        x = u * u * x0 + 2 * u * t * cx + t * t * x1;
        y = u * u * y0 + 2 * u * t * cy + t * t * y1;
        put();
      }
    }
  }
  return loops.map((points) => {
    const [a, b] = [points[0], points.at(-1)];
    return Math.hypot(a[0] - b[0], a[1] - b[1]) < 0.01 ? points.slice(0, -1) : points;
  });
}

const areaOf = (loop) => loop.reduce((sum, [x, y], i) => sum + x * loop[(i + 1) % loop.length][1] - loop[(i + 1) % loop.length][0] * y, 0) / 2;
function contains(loop, [x, y]) {
  let inside = false;
  for (let i = 0, j = loop.length - 1; i < loop.length; j = i++) {
    const [xi, yi] = loop[i];
    const [xj, yj] = loop[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

// Fills the outline with triangles, leaving the holes open.
function fill(loops) {
  const outers = loops.filter((loop) => !loops.some((other) => other !== loop && Math.abs(areaOf(other)) > Math.abs(areaOf(loop)) && contains(other, loop[0])));
  return outers.flatMap((outer) => {
    const holes = loops.filter((loop) => loop !== outer && !outers.includes(loop) && contains(outer, loop[0]));
    const flat = outer.flat();
    const starts = [];
    holes.forEach((hole) => {
      starts.push(flat.length / 2);
      flat.push(...hole.flat());
    });
    const index = earcut(flat, starts);
    const triangles = [];
    for (let i = 0; i < index.length; i += 3) triangles.push([0, 1, 2].map((k) => [flat[index[i + k] * 2], flat[index[i + k] * 2 + 1]]));
    return triangles;
  });
}

const push = (out, [x, y], z, n, surface, body) => out.push(x, y, z, n[0], n[1], n[2], surface, body);

// Front and back faces from convex polygons, counter-clockwise when seen from the front.
function caps(out, polygon, depth, body) {
  const loop = areaOf(polygon) < 0 ? [...polygon].reverse() : polygon;
  for (let i = 1; i < loop.length - 1; i++) {
    for (const p of [loop[0], loop[i], loop[i + 1]]) push(out, p, 0, [0, 0, 1], FRONT, body);
    for (const p of [loop[0], loop[i + 1], loop[i]]) push(out, p, -depth, [0, 0, -1], FRONT, body);
  }
}
function wall(out, a, b, na, nb, depth, body) {
  const corners = [[a, 0, na], [b, 0, nb], [b, -depth, nb], [a, 0, na], [b, -depth, nb], [a, -depth, na]];
  corners.forEach(([p, z, n]) => push(out, p, z, n, SIDE, body));
}

// Keeps the part of a convex polygon that is closer to `seed` than to `other`.
function closer(polygon, seed, other) {
  const [nx, ny] = [other[0] - seed[0], other[1] - seed[1]];
  const limit = (other[0] ** 2 + other[1] ** 2 - seed[0] ** 2 - seed[1] ** 2) / 2;
  const side = ([x, y]) => x * nx + y * ny - limit;
  const out = [];
  polygon.forEach((a, i) => {
    const b = polygon[(i + 1) % polygon.length];
    const [sa, sb] = [side(a), side(b)];
    if (sa <= 0) out.push(a);
    if ((sa < 0 && sb > 0) || (sa > 0 && sb < 0)) {
      const t = sa / (sa - sb);
      out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
    }
  });
  return out;
}

// One letter as a solid, plus the same letter in pieces. Coordinates are relative to its centre.
// `body` numbers continue across letters, so each solid and each piece can move on its own.
export function buildLetter({ char, size }, { depth, pieces, seed, body }) {
  const scale = size / UNITS;
  const loops = trace(char, scale);
  const xs = loops.flat().map((p) => p[0]);
  const ys = loops.flat().map((p) => p[1]);
  const center = [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2];
  const local = loops.map((loop) => loop.map(([x, y]) => [x - center[0], y - center[1]]));
  const triangles = fill(local);

  const solid = [];
  triangles.forEach((t) => caps(solid, t, depth, body));
  local.forEach((loop) => {
    // Outer loops and holes wind in opposite directions, so the outside is always on the same hand.
    const normals = loop.map((a, i) => {
      const b = loop[(i + 1) % loop.length];
      const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      return [-(b[1] - a[1]) / l, (b[0] - a[0]) / l, 0];
    });
    const blend = (n, m) => {
      // Curves get smooth shading, corners stay sharp.
      if (n[0] * m[0] + n[1] * m[1] < 0.86) return n;
      const l = Math.hypot(n[0] + m[0], n[1] + m[1]);
      return [(n[0] + m[0]) / l, (n[1] + m[1]) / l, 0];
    };
    loop.forEach((a, i) => {
      const b = loop[(i + 1) % loop.length];
      const n = normals[i];
      wall(solid, a, b, blend(n, normals.at(i - 1)), blend(n, normals[(i + 1) % loop.length]), depth, body);
    });
  });

  // Cracks: scatter points inside the letter, and every point owns the area nearest to it.
  const random = rng(seed);
  const box = [Math.min(...xs) - center[0], Math.min(...ys) - center[1], Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)];
  const inside = (p) => local.reduce((hit, loop) => (contains(loop, p) ? !hit : hit), false);
  const seeds = [];
  for (let tries = 0; seeds.length < pieces && tries < 4000; tries++) {
    const p = [box[0] + random() * box[2], box[1] + random() * box[3]];
    const spacing = Math.sqrt((box[2] * box[3]) / pieces) * 0.5;
    if (inside(p) && seeds.every((s) => Math.hypot(s[0] - p[0], s[1] - p[1]) > spacing)) seeds.push(p);
  }
  const broken = [];
  const shards = [];
  seeds.forEach((seed2, i) => {
    const polygons = [];
    let [area, cx, cy] = [0, 0, 0];
    triangles.forEach((triangle) => {
      let polygon = triangle;
      for (let j = 0; j < seeds.length && polygon.length > 2; j++) if (j !== i) polygon = closer(polygon, seed2, seeds[j]);
      const a = Math.abs(areaOf(polygon));
      if (polygon.length < 3 || a < 0.02) return;
      polygons.push(polygon);
      const [mx, my] = polygon.reduce((m, p) => [m[0] + p[0] / polygon.length, m[1] + p[1] / polygon.length], [0, 0]);
      area += a;
      cx += mx * a;
      cy += my * a;
    });
    if (!polygons.length) return;
    const middle = [cx / area, cy / area];
    const number = body + 1 + shards.length;
    polygons.forEach((polygon) => {
      const loop = (areaOf(polygon) < 0 ? [...polygon].reverse() : polygon).map(([x, y]) => [x - middle[0], y - middle[1]]);
      caps(broken, loop, depth, number);
      loop.forEach((a, k) => {
        const b = loop[(k + 1) % loop.length];
        const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
        if (l < 0.01) return;
        const n = [(b[1] - a[1]) / l, -(b[0] - a[0]) / l, 0];
        // Reversed, because this loop runs the other way round from the letter's own outline.
        wall(broken, b, a, n, n, depth, number);
      });
    });
    shards.push({ at: middle, size: Math.sqrt(area) });
  });
  return { center, solid, broken, shards, bodies: 1 + shards.length };
}
