// Interface sounds, synthesised on the spot with Web Audio: no files to download. Off until the
// visitor turns them on.
let context = null;
let master = null;
let engine = null;
let on = false;
const listeners = new Set();

export const isSoundOn = () => on;
export function onSoundChange(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function noise(seconds) {
  const buffer = context.createBuffer(1, context.sampleRate * seconds, context.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  const source = context.createBufferSource();
  source.buffer = buffer;
  return source;
}

// A gain that jumps to `peak` and fades out over `length` seconds.
function envelope(at, peak, length) {
  const gain = context.createGain();
  gain.gain.setValueAtTime(0.0001, at);
  gain.gain.exponentialRampToValueAtTime(peak, at + 0.004);
  gain.gain.exponentialRampToValueAtTime(0.0001, at + length);
  gain.connect(master);
  return gain;
}

function tone(type, from, to, peak, length, delay = 0) {
  const at = context.currentTime + delay;
  const osc = context.createOscillator();
  osc.type = type;
  osc.frequency.setValueAtTime(from, at);
  osc.frequency.exponentialRampToValueAtTime(to, at + length);
  osc.connect(envelope(at, peak, length));
  osc.start(at);
  osc.stop(at + length + 0.02);
}

const SOUNDS = {
  tick: () => tone("triangle", 2100, 1300, 0.05, 0.03),
  tap: () => tone("sine", 320, 90, 0.35, 0.12),
  key: () => {
    const at = context.currentTime;
    const source = noise(0.03);
    const filter = context.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.value = 1800 + Math.random() * 1600;
    source.connect(filter).connect(envelope(at, 0.16, 0.028));
    source.start(at);
  },
  open: () => {
    tone("square", 180, 360, 0.05, 0.09);
    tone("square", 360, 720, 0.05, 0.12, 0.07);
  },
  burst: () => {
    const at = context.currentTime;
    const source = noise(0.7);
    const filter = context.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.setValueAtTime(2600, at);
    filter.frequency.exponentialRampToValueAtTime(120, at + 0.65);
    source.connect(filter).connect(envelope(at, 0.4, 0.68));
    source.start(at);
  },
  // Two short honks, the native language of a Kolkata taxi.
  horn: () => {
    for (const delay of [0, 0.19]) {
      tone("sawtooth", 392, 388, 0.09, 0.14, delay);
      tone("sawtooth", 494, 489, 0.09, 0.14, delay);
    }
  },
};

export function play(name) {
  if (on && context) SOUNDS[name]();
}

// The taxi's engine: a low hum that rises with speed. 0 is silent.
export function hum(speed) {
  if (!on || !engine) return;
  const amount = Math.min(1, Math.abs(speed) / 26);
  engine.gain.gain.setTargetAtTime(amount * 0.09, context.currentTime, 0.12);
  engine.osc.frequency.setTargetAtTime(46 + amount * 58, context.currentTime, 0.12);
}

function blip(event) {
  const target = event.target.closest?.("a, button, summary, [data-tool]");
  if (!target || target.contains(event.relatedTarget)) return;
  play("tick");
}
const tap = (event) => event.target.closest?.("a, button, summary") && play("tap");

export function setSound(next) {
  if (next === on) return;
  on = next;
  if (on) {
    if (!context) {
      context = new AudioContext();
      master = context.createGain();
      master.gain.value = 0.5;
      master.connect(context.destination);
      const osc = context.createOscillator();
      const filter = context.createBiquadFilter();
      const gain = context.createGain();
      osc.type = "sawtooth";
      filter.type = "lowpass";
      filter.frequency.value = 240;
      gain.gain.value = 0;
      osc.connect(filter).connect(gain).connect(master);
      osc.start();
      engine = { osc, gain };
    }
    context.resume();
    play("open");
    document.addEventListener("pointerover", blip);
    document.addEventListener("click", tap);
  } else {
    context?.suspend();
    document.removeEventListener("pointerover", blip);
    document.removeEventListener("click", tap);
  }
  listeners.forEach((listener) => listener());
}
