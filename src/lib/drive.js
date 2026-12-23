// Driving Commit City by hand: how the taxi handles, what happens when it hits a building, and where
// every broken piece goes. Plain numbers in and out; src/lib/city.js does the drawing.
import { clamp, lerp } from "./scenery.js";

const TOP_SPEED = 19;
const REVERSE = 6.5;
const GRAVITY = 19;
const CAR = { front: 1.2, side: 0.56 };
const MAX_PIECES = 1500;
const REST = 7; // Seconds a piece lies around before it clears away.

export const PIECE_FLOATS = 20; // Centre, turn, size, corner in the building, building size, then seed, tone, kind, scale.

// `buildings` and `lamps` are everything that can break: { pos, size, seed, tone }. `edges` is where
// the land stops: { bank, end, side, bridge }.
export function createDrive({ buildings, lamps, edges, start, random = Math.random, onSmash, onLamp }) {
  const car = { x: start.x, z: start.z, yaw: 0, vx: start.speed ?? 0, vz: 0, steer: 0, speed: start.speed ?? 0, slip: 0, pull: 0 };
  const input = { gas: 0, brake: 0, steer: 0, slide: false };
  const standing = buildings.map(() => true);
  const lit = lamps.map(() => true);
  const buffer = new Float32Array(MAX_PIECES * PIECE_FLOATS);
  let pieces = [];
  let shake = 0;
  let slow = 0;

  const breakUp = (thing, kind, [cols, rows, deep], push) => {
    const [w, h, d] = thing.size;
    const cuts = (n, length) => {
      const at = Array.from({ length: n + 1 }, (_, i) => (i / n) * length);
      for (let i = 1; i < n; i++) at[i] += (random() - 0.5) * (length / n) * 0.5;
      return at;
    };
    const ys = cuts(rows, h);
    for (let j = 0; j < rows; j++) {
      const xs = cuts(cols, w);
      const zs = cuts(deep, d);
      for (let i = 0; i < cols; i++) {
        for (let k = 0; k < deep; k++) {
          const from = [xs[i], ys[j], zs[k]];
          const size = [xs[i + 1] - xs[i], ys[j + 1] - ys[j], zs[k + 1] - zs[k]];
          const p = [thing.pos[0] - w / 2 + from[0] + size[0] / 2, thing.pos[1] + from[1] + size[1] / 2, thing.pos[2] - d / 2 + from[2] + size[2] / 2];
          // The street level takes the hit; what stands above it leans over and comes down after.
          const near = Math.exp(-(p[1] - thing.pos[1]) * 0.6);
          const [ax, az] = [p[0] - car.x, p[2] - car.z];
          const away = Math.hypot(ax, az) || 1;
          const kick = push * (0.25 + near * (0.55 + random() * 0.6));
          const burst = (1.2 + near * 5) * (0.4 + random() * 0.8);
          pieces.push({
            p,
            v: [
              (car.vx / (car.speed || 1)) * kick + (ax / away) * burst,
              1 + near * (2 + random() * 6.5),
              (car.vz / (car.speed || 1)) * kick + (az / away) * burst,
            ],
            q: [0, 0, 0, 1],
            w: [0, 1, 2].map(() => (random() - 0.5) * (3 + near * 13)),
            size,
            from,
            whole: thing.size,
            look: [thing.seed ?? 0, thing.tone ?? 0, kind],
            still: 0,
            fade: 1,
          });
        }
      }
    }
    if (pieces.length > MAX_PIECES) pieces = pieces.slice(pieces.length - MAX_PIECES);
  };

  // The car against an upright box: three circles along its length are plenty at this size.
  const touches = (thing, reach) => {
    const [cos, sin] = [Math.cos(car.yaw), Math.sin(car.yaw)];
    return [-0.62, 0.05, 0.7].some((along) => {
      const dx = Math.max(Math.abs(car.x + cos * along - thing.pos[0]) - thing.size[0] / 2, 0);
      const dz = Math.max(Math.abs(car.z + sin * along - thing.pos[2]) - thing.size[2] / 2, 0);
      return dx * dx + dz * dz < reach * reach;
    });
  };

  const hit = () => {
    const pace = Math.hypot(car.vx, car.vz);
    if (pace < 0.7) return;
    buildings.forEach((b, i) => {
      if (!standing[i] || Math.abs(b.pos[0] - car.x) > 3 || Math.abs(b.pos[2] - car.z) > 3 || !touches(b, 0.55)) return;
      standing[i] = false;
      const h = b.size[1];
      breakUp(b, 0, h < 3 ? [3, clamp(Math.round(h / 0.5), 3, 5), 3] : [3, clamp(Math.round(h / 0.62), 5, 16), 2], Math.max(pace, 5));
      const loss = clamp(0.08 + h * 0.018, 0.08, 0.26);
      car.vx *= 1 - loss;
      car.vz *= 1 - loss;
      shake = Math.max(shake, clamp(0.16 + h * 0.045, 0, 0.6));
      if (h > 5 && pace > 8) slow = 0.32; // The big days deserve a moment.
      onSmash?.(b, i);
    });
    lamps.forEach((lamp, i) => {
      if (!lit[i] || Math.abs(lamp.pos[0] - car.x) > 2 || !touches(lamp, 0.5)) return;
      lit[i] = false;
      breakUp(lamp, 1, [1, 2, 1], pace);
      breakUp(lamp.head, 1, [1, 1, 1], pace);
      shake = Math.max(shake, 0.08);
      onLamp?.(lamp, i);
    });
  };

  const handle = (dt) => {
    const gas = clamp(input.gas, 0, 1);
    const brake = clamp(input.brake, 0, 1);
    car.steer += (clamp(input.steer, -1, 1) - car.steer) * (1 - Math.exp(-dt * 9));
    let [cos, sin] = [Math.cos(car.yaw), Math.sin(car.yaw)];
    let along = car.vx * cos + car.vz * sin;
    const before = along;

    // Slow cars can't spin on the spot, and fast ones turn wider. With a foot on the gas there's always
    // a little turn, so nobody ends up stuck with their nose against something.
    const bite = clamp((along >= 0 && gas ? Math.max(along, 2) : along) / 5, -1, 1) * (1 - 0.42 * clamp(Math.abs(along) / TOP_SPEED, 0, 1));
    car.yaw += car.steer * bite * (input.slide ? 3.8 : 2.9) * dt;
    [cos, sin] = [Math.cos(car.yaw), Math.sin(car.yaw)];

    along = car.vx * cos + car.vz * sin;
    let across = -car.vx * sin + car.vz * cos;
    if (gas) along += gas * 17 * (1 - clamp(along / TOP_SPEED, 0, 1) ** 2) * dt;
    if (brake) along = along > 0.3 ? Math.max(0, along - brake * 34 * dt) : Math.max(-REVERSE, along - brake * 12 * dt);
    if (!gas && !brake) along *= Math.exp(-dt * 0.9);
    if (input.slide) along *= Math.exp(-dt * 0.55);
    across *= Math.exp(-dt * (input.slide ? 1.5 : 7.5));
    car.vx = along * cos - across * sin;
    car.vz = along * sin + across * cos;
    car.slip = across;
    car.pull = lerp(car.pull, dt ? (along - before) / dt : 0, 0.15);

    const wasOnLand = car.x >= edges.bank;
    car.x += car.vx * dt;
    car.z += car.vz * dt;
    const stop = (axis, limit, sign) => {
      if ((car[axis] - limit) * sign <= 0) return;
      car[axis] = limit;
      const v = axis === "x" ? "vx" : "vz";
      if (Math.abs(car[v]) > 5) shake = Math.max(shake, 0.2);
      if (car[v] * sign > 0) car[v] *= -0.3;
      // Ease the nose round, always towards the middle of the city, so corners can't hold on to anyone.
      const into = (axis === "x" ? cos : sin) * sign;
      if (gas && into > 0) {
        const inward = cos * -car.z - sin * ((edges.bank + edges.end) / 2 - car.x);
        car.yaw += (inward < 0 ? -1 : 1) * (0.25 + into) * 3.2 * dt;
      }
    };
    if (car.x < edges.bank) {
      // Only the bridge crosses the river.
      if (Math.abs(car.z) > edges.bridge.side && wasOnLand) stop("x", edges.bank, -1);
      else {
        stop("z", edges.bridge.side, 1);
        stop("z", -edges.bridge.side, -1);
        stop("x", edges.bridge.from, -1);
      }
    } else {
      stop("x", edges.end, 1);
      stop("z", edges.side, 1);
      stop("z", -edges.side, -1);
    }
    car.speed = Math.hypot(car.vx, car.vz);
  };

  const floorAt = (x, z) => (x < edges.bank - 1.2 && Math.abs(z) > 2.45 ? -Infinity : 0);

  const fall = (dt) => {
    const [cos, sin] = [Math.cos(car.yaw), Math.sin(car.yaw)];
    for (const s of pieces) {
      const { p, v, q, w, size } = s;
      // The car shoves loose pieces out of its way.
      const [dx, dz] = [p[0] - car.x, p[2] - car.z];
      if (Math.abs(dx) < 2 && Math.abs(dz) < 2 && p[1] < 1.1 && car.speed > 0.5) {
        const f = dx * cos + dz * sin;
        const a = -dx * sin + dz * cos;
        const reach = Math.max(size[0], size[2]) * 0.4;
        if (Math.abs(f) < CAR.front + reach && Math.abs(a) < CAR.side + reach) {
          const out = a < 0 ? -1 : 1;
          v[0] = car.vx * 1.12 - sin * out * 2.4;
          v[2] = car.vz * 1.12 + cos * out * 2.4;
          v[1] = Math.max(v[1], 1 + car.speed * 0.16 * random());
          w[0] += (random() - 0.5) * 9;
          w[2] += (random() - 0.5) * 9;
          s.still = 0;
        }
      }
      if (s.still > 0.4) {
        s.still += dt;
        if (s.still > REST) s.fade -= dt * 1.8;
        continue;
      }

      v[1] -= GRAVITY * dt;
      for (let k = 0; k < 3; k++) p[k] += v[k] * dt;
      const h = dt / 2;
      let x = q[0] + h * (w[0] * q[3] + w[1] * q[2] - w[2] * q[1]);
      let y = q[1] + h * (w[1] * q[3] + w[2] * q[0] - w[0] * q[2]);
      let z = q[2] + h * (w[2] * q[3] + w[0] * q[1] - w[1] * q[0]);
      let r = q[3] - h * (w[0] * q[0] + w[1] * q[1] + w[2] * q[2]);
      const length = Math.sqrt(x * x + y * y + z * z + r * r);
      q[0] = x /= length;
      q[1] = y /= length;
      q[2] = z /= length;
      q[3] = r /= length;

      // How upright each side is, and so how far the piece reaches down from its middle.
      const upX = 2 * (x * y + r * z);
      const upY = 1 - 2 * (x * x + z * z);
      const upZ = 2 * (y * z - r * x);
      const reach = (Math.abs(upX) * size[0] + Math.abs(upY) * size[1] + Math.abs(upZ) * size[2]) / 2;
      const floor = floorAt(p[0], p[2]);
      if (p[1] - reach <= floor) {
        p[1] = floor + reach;
        v[1] = v[1] < -1.2 ? v[1] * -0.3 : 0;
        const grip = Math.exp(-dt * 5);
        v[0] *= grip;
        v[2] *= grip;
        // Tip over onto the nearest face instead of balancing on a corner: turn the most upright axis
        // all the way up. Only how far it leans sideways matters.
        let lean = upY;
        let leanX = 2 * (x * y - r * z);
        let leanZ = 2 * (y * z + r * x);
        if (Math.abs(upX) > Math.abs(lean)) {
          lean = upX;
          leanX = 1 - 2 * (y * y + z * z);
          leanZ = 2 * (x * z - r * y);
        }
        if (Math.abs(upZ) > Math.abs(lean)) {
          lean = upZ;
          leanX = 2 * (x * z + r * y);
          leanZ = 1 - 2 * (x * x + y * y);
        }
        const push = (lean < 0 ? -90 : 90) * dt;
        const damp = Math.exp(-dt * 7);
        w[0] = (w[0] - leanZ * push) * damp;
        w[2] = (w[2] + leanX * push) * damp;
        w[1] *= damp;
        const calm = v[0] ** 2 + v[2] ** 2 < 0.05 && w[0] ** 2 + w[1] ** 2 + w[2] ** 2 < 0.06 && leanX * leanX + leanZ * leanZ < 0.001;
        s.still = calm ? s.still + dt : 0;
      }
    }
    pieces = pieces.filter((s) => s.fade > 0 && s.p[1] > -6);
  };

  return {
    car,
    input,
    get shake() {
      return shake;
    },
    get pieces() {
      return pieces.length;
    },
    get left() {
      return standing.reduce((n, up) => n + up, 0);
    },
    standing,
    lit,
    step(delta) {
      if (delta <= 0) return;
      slow = Math.max(0, slow - delta);
      shake *= Math.exp(-delta * 5.5);
      const dt = delta * (slow > 0 ? 0.28 : 1);
      handle(dt);
      hit();
      fall(dt);
    },
    // Fills the buffer the shader reads. Returns how many pieces are in it.
    write() {
      let at = 0;
      const put = (values) => {
        for (let k = 0; k < values.length; k++) buffer[at++] = values[k];
      };
      for (const s of pieces) {
        put(s.p);
        put(s.q);
        put(s.size);
        put(s.from);
        put(s.whole);
        put(s.look);
        buffer[at++] = Math.max(0, s.fade);
      }
      return pieces.length;
    },
    buffer,
  };
}
