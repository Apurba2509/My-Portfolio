// Small WebGL2 toolkit shared by the hero lens, Commit City and the black hole poster.
import { gsap } from "./gsap";

// Returns null where graphics would run on the CPU: the page's plain version is better than a slideshow.
export function getGL(canvas, options) {
  return canvas.getContext("webgl2", { powerPreference: "high-performance", failIfMajorPerformanceCaveat: true, ...options });
}

// GLSL leaves smoothstep() undefined when its first edge is the larger one, which is the natural way
// to write a falling ramp. This version works in both directions, so shaders can just use it.
const RAMP = [["float", "float"], ["vec2", "vec2"], ["vec3", "vec3"], ["float", "vec2"], ["float", "vec3"]]
  .map(([E, T]) => `${T} ramp(${E} a, ${E} b, ${T} x) { ${T} t = clamp((x - a) / (b - a), 0.0, 1.0); return t * t * (3.0 - 2.0 * t); }`)
  .join(" ");
function withRamp(source) {
  const text = source.trim();
  if (!text.includes("smoothstep(")) return text;
  const header = text.match(/^#version 300 es\n(precision \w+ float;\n)?/)[0];
  return `${header}${RAMP}\n${text.slice(header.length).replaceAll("smoothstep(", "ramp(")}`;
}

function link(gl, [vertex, fragment, varyings]) {
  const program = gl.createProgram();
  const shaders = [
    [gl.VERTEX_SHADER, vertex],
    [gl.FRAGMENT_SHADER, fragment],
  ].map(([type, source]) => {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, withRamp(source));
    gl.compileShader(shader);
    gl.attachShader(program, shader);
    return shader;
  });
  if (varyings) gl.transformFeedbackVaryings(program, varyings, gl.INTERLEAVED_ATTRIBS);
  gl.linkProgram(program);
  return { program, shaders };
}

function finish(gl, { program, shaders }) {
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    const log = shaders.map((s) => gl.getShaderInfoLog(s)).filter(Boolean).join("\n") || gl.getProgramInfoLog(program);
    throw new Error(log || "Shader failed");
  }
  // u.name gives a uniform's location, looked up once.
  const cache = {};
  const u = new Proxy(cache, { get: (c, name) => (name in c ? c[name] : (c[name] = gl.getUniformLocation(program, name))) });
  return { program, u };
}

export const createProgram = (gl, vertex, fragment, varyings) => finish(gl, link(gl, [vertex, fragment, varyings]));

// Compiles several programs side by side, without freezing the page while the driver works.
export async function createPrograms(gl, sources) {
  const parallel = gl.getExtension("KHR_parallel_shader_compile");
  const linked = Object.entries(sources).map(([name, source]) => [name, link(gl, source)]);
  if (parallel) {
    while (!linked.every(([, l]) => gl.getProgramParameter(l.program, parallel.COMPLETION_STATUS_KHR) || gl.isContextLost())) {
      await new Promise((resolve) => setTimeout(resolve, 12));
    }
  }
  return Object.fromEntries(linked.map(([name, l]) => [name, finish(gl, l)]));
}

// Covers the screen with one triangle; the vertex shader builds it from gl_VertexID.
export const SCREEN_VERTEX = `#version 300 es
out vec2 vUv;
void main() {
  vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  vUv = p;
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;

// Keeps a canvas's pixels matched to its size on the page. Returns a stop function.
export function fitCanvas(canvas, maxDpr, onResize) {
  const fit = () => {
    const dpr = Math.min(window.devicePixelRatio || 1, maxDpr);
    const w = Math.max(1, Math.round(canvas.clientWidth * dpr));
    const h = Math.max(1, Math.round(canvas.clientHeight * dpr));
    if (canvas.width === w && canvas.height === h) return;
    canvas.width = w;
    canvas.height = h;
    onResize?.(w, h, dpr);
  };
  fit();
  const observer = new ResizeObserver(fit);
  observer.observe(canvas);
  return () => observer.disconnect();
}

// Calls frame(seconds, delta) on GSAP's clock, but only while `el` is on screen.
export function loopWhileVisible(el, frame) {
  let running = false;
  let last = 0;
  const tick = () => {
    const now = performance.now();
    const delta = Math.min((now - last) / 1000, 0.05);
    last = now;
    frame(now / 1000, delta);
  };
  const observer = new IntersectionObserver((entries) => {
    const visible = entries[entries.length - 1].isIntersecting;
    if (visible === running) return;
    running = visible;
    last = performance.now();
    if (visible) gsap.ticker.add(tick);
    else gsap.ticker.remove(tick);
  });
  observer.observe(el);
  return () => {
    observer.disconnect();
    gsap.ticker.remove(tick);
  };
}

// Runs `load` once, a screen or so before `el` scrolls into view, so heavy scenes never slow the
// first load. `load` returns a stop function. Pass the scene's `canvas` to have it rebuilt when the
// browser takes the graphics context away (phones do this in the background), and `onFail` to tidy
// up when the scene can't run at all.
export function whenNear(el, load, { canvas, onFail } = {}) {
  let cleanup;
  let stopped = false;
  const start = () =>
    Promise.resolve()
      .then(load)
      .then((stop) => {
        if (stopped) stop?.();
        else cleanup = stop;
      })
      .catch((error) => {
        console.warn("Scene skipped:", error.message);
        if (!stopped) onFail?.();
      });
  const observer = new IntersectionObserver(
    (entries) => {
      if (!entries.some((e) => e.isIntersecting)) return;
      observer.disconnect();
      start();
    },
    { rootMargin: "120% 0px" }
  );
  observer.observe(el);
  const lost = (event) => {
    event.preventDefault();
    cleanup?.();
    cleanup = null;
  };
  canvas?.addEventListener("webglcontextlost", lost);
  canvas?.addEventListener("webglcontextrestored", start);
  return () => {
    stopped = true;
    observer.disconnect();
    canvas?.removeEventListener("webglcontextlost", lost);
    canvas?.removeEventListener("webglcontextrestored", start);
    cleanup?.();
  };
}
