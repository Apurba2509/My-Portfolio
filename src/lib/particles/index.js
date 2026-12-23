// The stack sculpture: tens of thousands of particles that turn from one shape into the next.
// Uses WebGPU where the browser has it and WebGL2 everywhere else.
import { fitCanvas, loopWhileVisible } from "../gl";
import { buildTargets, SHAPES } from "./shapes";
import { createWebGL } from "./webgl";
import { createWebGPU } from "./webgpu";

const FOCAL = 2.05;
const CAMERA = 4.2;
const mix = (a, b, t) => a + (b - a) * t;

// Everything starts in its place in the first shape, so the sculpture is whole when it scrolls in.
const frame = (canvas) => {
  const aspect = canvas.clientWidth / canvas.clientHeight;
  const tall = aspect < 0.95;
  return { aspect, tall, scale: tall ? 0.7 : 1.3, offset: tall ? [0, 0.72] : [Math.min(1.5, aspect * 0.66), 0] };
};

export async function createSculpture(canvas, { renderer } = {}) {
  const small = window.innerWidth < 768;
  const settled = (targets, n) => {
    const { scale, offset } = frame(canvas);
    return new Float32Array(n * 4).map((_, i) => (i % 4 === 3 ? targets[i] : targets[i] * scale + (offset[i % 4] ?? 0)));
  };
  // A canvas only ever gives out one kind of context, so decide before touching it.
  let engine = null;
  let count = small ? 32768 : 65536;
  if (navigator.gpu && renderer !== "webgl") {
    engine = await createWebGPU(canvas, count, buildTargets(count), settled).catch(() => null);
  }
  if (!engine) {
    count = small ? 16384 : 32768;
    engine = createWebGL(canvas, count, buildTargets(count), settled);
  }
  if (!engine) throw new Error("No WebGPU or WebGL2");

  let dpr = 1;
  const stopFit = fitCanvas(canvas, 2, (w, h, d) => {
    dpr = d;
  });
  dpr = Math.min(window.devicePixelRatio || 1, 2);

  const pointer = { x: 9, y: 9, push: 0, lookX: 0, lookY: 0 };
  let stage = 0;
  let stir = 0;
  let shock = -1;
  let lookX = 0;
  let lookY = 0;

  const draw = (time, delta) => {
    const { aspect, tall, scale, offset } = frame(canvas);
    lookX = mix(lookX, pointer.lookX, 1 - Math.exp(-delta * 4));
    lookY = mix(lookY, pointer.lookY, 1 - Math.exp(-delta * 4));
    stir *= Math.exp(-delta * 3.2);
    if (shock >= 0) shock = shock > 1.6 ? -1 : shock + delta;

    const last = SHAPES.length - 1;
    const shapeA = Math.min(Math.floor(stage), last - 1);
    const morph = Math.min(1, stage - shapeA);
    const eased = morph * morph * (3 - 2 * morph);
    engine.draw({
      time: time % 1000,
      delta: Math.min(delta, 1 / 30),
      shapeA,
      shapeB: shapeA + 1,
      morph,
      stir,
      shock,
      pointer: [pointer.x, pointer.y],
      push: pointer.push,
      // One full turn per change, plus a slow sway and a glance towards the pointer.
      yaw: eased * Math.PI * 2 + Math.sin(time * 0.35) * 0.42 + lookX * 0.45,
      pitch: 0.2 - lookY * 0.28 + Math.sin(time * 0.27) * 0.05,
      scale,
      offset,
      size: (tall ? 0.85 : 0.95) * dpr,
      aspect,
      focal: FOCAL,
    });
  };

  const stopLoop = loopWhileVisible(canvas, draw);
  return {
    count,
    label: engine.label,
    // 0 is the first shape, 1 the second, and everything between is mid-change.
    setStage(value) {
      stage = value;
    },
    // x and y run from -1 to 1 across the canvas.
    point(x, y) {
      const aspect = canvas.width / canvas.height;
      pointer.x = (x * aspect * CAMERA) / FOCAL;
      pointer.y = (y * CAMERA) / FOCAL;
      pointer.push = 1;
      pointer.lookX = x;
      pointer.lookY = y;
    },
    leave() {
      pointer.push = 0;
      pointer.lookX = 0;
      pointer.lookY = 0;
    },
    stir() {
      stir = 1;
    },
    burst() {
      shock = 0;
    },
    destroy() {
      stopLoop();
      stopFit();
      engine.destroy();
    },
  };
}
