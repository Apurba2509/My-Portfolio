import { useEffect, useRef, useState } from "react";
import { gsap } from "../lib/gsap";
import { getLenis } from "../lib/smooth";
import { hum, play } from "../lib/sound";

const SECONDS = 60;
const KEYS = {
  ArrowUp: "gas", KeyW: "gas",
  ArrowDown: "brake", KeyS: "brake",
  ArrowLeft: "left", KeyA: "left",
  ArrowRight: "right", KeyD: "right",
  Space: "slide",
};
const day = (date) => date.toLocaleDateString("en-GB", { timeZone: "UTC", weekday: "short", day: "numeric", month: "short" });

// Commit City with you at the wheel: sixty seconds to flatten as much of the year as you can.
// Keys on a computer; on a phone, hold anywhere to drive and slide to steer.
export default function Drive({ scene, onLeave }) {
  const root = useRef(null);
  const again = useRef(null);
  const actions = useRef({});
  const [result, setResult] = useState(null);

  useEffect(() => {
    const el = root.current;
    const one = (name) => el.querySelector(`[data-${name}]`);
    const [curtain, score, clock, last, help, ring, knob] = ["curtain", "score", "clock", "last", "help", "ring", "knob"].map(one);
    const total = scene.year.total;
    const held = new Set();
    let input = null;
    let commits = 0;
    let days = 0;
    let left = SECONDS;
    let moving = false; // The clock waits for the first push on the pedal.
    let over = false;
    let thumb = null;
    let cut = null;

    const apply = () => {
      if (!input) return;
      const free = !over;
      const dx = thumb ? thumb.x - thumb.from[0] : 0;
      const dy = thumb ? thumb.y - thumb.from[1] : 0;
      const pull = dy > 64 && dy > Math.abs(dx);
      input.gas = free && (held.has("gas") || (thumb && !pull)) ? 1 : 0;
      input.brake = free && (held.has("brake") || pull) ? 1 : 0;
      input.steer = free ? gsap.utils.clamp(-1, 1, (held.has("right") ? 1 : 0) - (held.has("left") ? 1 : 0) + dx / 74) : 0;
      input.slide = free && held.has("slide");
      if (!moving && (input.gas || input.brake)) {
        moving = true;
        gsap.to(help, { autoAlpha: 0, y: 12, duration: 0.4, delay: 1.6 });
      }
    };
    const letGo = () => {
      held.clear();
      thumb = null;
      gsap.to(ring, { autoAlpha: 0, scale: 0.7, duration: 0.2 });
      apply();
    };

    const finish = () => {
      over = true;
      letGo();
      setResult({ commits, total, days, seconds: SECONDS - left, all: days === scene.year.active });
    };
    const onSmash = (building, standing) => {
      play("burst");
      if (over) return;
      commits += building.count;
      days += 1;
      score.textContent = commits;
      last.textContent = `+${building.count} · ${day(building.date)}`;
      gsap.fromTo(last, { autoAlpha: 1, y: -10 }, { y: 0, duration: 0.35, ease: "back.out(3)", overwrite: true });
      gsap.to(last, { autoAlpha: 0, duration: 0.4, delay: 1.4 });
      gsap.fromTo(score, { scale: 1.18 }, { scale: 1, transformOrigin: "0% 50%", duration: 0.35, ease: "power3.out", overwrite: true });
      if (!standing) finish();
    };
    const onFrame = ({ delta, speed }) => {
      hum(speed);
      if (!moving || over) return;
      left = Math.max(0, left - delta);
      clock.textContent = left.toFixed(1);
      clock.classList.toggle("text-taxi", left < 10);
      if (!left) finish();
    };

    const begin = () => {
      cut?.kill();
      cut = gsap
        .timeline()
        .to(curtain, { autoAlpha: 1, duration: 0.2, ease: "none" })
        .add(() => {
          setResult(null);
          commits = days = 0;
          left = SECONDS;
          moving = over = false;
          score.textContent = 0;
          clock.textContent = SECONDS.toFixed(1);
          clock.classList.remove("text-taxi");
          gsap.killTweensOf([help, last]);
          gsap.set(help, { autoAlpha: 1, y: 0 });
          gsap.set(last, { autoAlpha: 0 });
          input = scene.drive({ onSmash, onFrame });
          el.focus({ preventScroll: true });
          apply();
        })
        .to(curtain, { autoAlpha: 0, duration: 0.7, ease: "power2.inOut" });
    };
    const leave = () => {
      cut?.kill();
      cut = gsap.to(curtain, { autoAlpha: 1, duration: 0.2, ease: "none", onComplete: onLeave });
    };
    actions.current = { begin, leave };

    const keys = (e) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const down = e.type === "keydown";
      if (e.code === "Tab") return;
      if (e.target.closest?.("button") && (e.code === "Space" || e.code === "Enter")) return;
      // The page's own shortcuts wait until the drive is over.
      e.stopPropagation();
      if (KEYS[e.code]) {
        e.preventDefault();
        if (down) held.add(KEYS[e.code]);
        else held.delete(KEYS[e.code]);
        apply();
      } else if (!down || e.repeat) return;
      else if (e.code === "Escape") leave();
      else if (e.code === "KeyR") begin();
      else if (e.code === "KeyH") play("horn");
      else if (/^(Page|Home|End)/.test(e.code)) e.preventDefault();
    };
    const press = (e) => {
      if (over || thumb || e.button || e.target.closest("button")) return;
      const r = el.getBoundingClientRect();
      el.setPointerCapture(e.pointerId);
      thumb = { id: e.pointerId, from: [e.clientX, e.clientY], x: e.clientX, y: e.clientY };
      gsap.set(ring, { x: e.clientX - r.left, y: e.clientY - r.top });
      gsap.set(knob, { x: 0, y: 0 });
      gsap.to(ring, { autoAlpha: 1, scale: 1, duration: 0.2, overwrite: true });
      apply();
    };
    const slide = (e) => {
      if (thumb?.id !== e.pointerId) return;
      thumb.x = e.clientX;
      thumb.y = e.clientY;
      const [dx, dy] = [thumb.x - thumb.from[0], thumb.y - thumb.from[1]];
      const far = Math.max(1, Math.hypot(dx, dy) / 44);
      gsap.set(knob, { x: dx / far, y: dy / far });
      apply();
    };
    const lift = (e) => thumb?.id === e.pointerId && letGo();
    // Dragging the scrollbar takes you out of the city, and out of the car.
    const scrolled = () => {
      if (Math.abs(el.getBoundingClientRect().top) > window.innerHeight * 0.4) onLeave();
    };

    getLenis()?.stop();
    document.documentElement.classList.add("driving");
    window.addEventListener("keydown", keys, true);
    window.addEventListener("keyup", keys, true);
    window.addEventListener("blur", letGo);
    window.addEventListener("scroll", scrolled, { passive: true });
    el.addEventListener("pointerdown", press);
    el.addEventListener("pointermove", slide);
    el.addEventListener("pointerup", lift);
    el.addEventListener("pointercancel", lift);
    begin();

    return () => {
      cut?.kill();
      gsap.killTweensOf([help, last, ring, score]);
      hum(0);
      scene.park();
      document.documentElement.classList.remove("driving");
      getLenis()?.start();
      window.removeEventListener("keydown", keys, true);
      window.removeEventListener("keyup", keys, true);
      window.removeEventListener("blur", letGo);
      window.removeEventListener("scroll", scrolled);
      el.removeEventListener("pointerdown", press);
      el.removeEventListener("pointermove", slide);
      el.removeEventListener("pointerup", lift);
      el.removeEventListener("pointercancel", lift);
    };
  }, [scene, onLeave]);

  useEffect(() => {
    if (result) again.current?.focus({ preventScroll: true });
  }, [result]);

  return (
    <div
      ref={root}
      tabIndex={-1}
      role="group"
      aria-label="Driving through Commit City. Arrow keys or W A S D drive, Space drifts, R restarts and Escape leaves."
      className="absolute inset-0 z-20 touch-none text-bone outline-none select-none"
    >
      <div data-curtain className="absolute inset-0 bg-ink opacity-0" />

      <div className="pointer-events-none absolute inset-x-0 top-0 grid grid-cols-[1fr_auto_1fr] items-start gap-4 px-5 pt-5 md:px-10 md:pt-8 short:pt-4">
        <div className="-ml-3 justify-self-start">
          <div className="bg-ink/80 px-3 py-2">
            <p className="label text-bone/70">Flattened</p>
            <p className="display mt-2 text-[clamp(2.6rem,min(6vw,12svh),5rem)]">
              <span data-score className="inline-block text-taxi">
                0
              </span>
              <span className="label ml-2 align-baseline text-bone/70">/ {scene.year.total}</span>
            </p>
          </div>
          <p data-last className="label mt-2 ml-3 inline-block bg-bone px-2.5 py-1.5 whitespace-nowrap text-ink opacity-0" />
        </div>
        <div className="min-w-[6.5rem] bg-ink/80 px-3 py-2 text-center">
          <p className="label text-bone/70">Seconds</p>
          <p data-clock className="display tabular mt-2 text-[clamp(2.6rem,min(6vw,12svh),5rem)]">
            {SECONDS}.0
          </p>
        </div>
        <button
          type="button"
          onClick={() => actions.current.leave()}
          className="label pointer-events-auto justify-self-end border border-bone/40 bg-ink/70 px-3 py-2.5 transition-colors duration-300 hover:bg-bone hover:text-ink md:px-4"
        >
          Leave<span className="pointer-coarse:hidden"> · Esc</span>
        </button>
      </div>

      <div data-help className="pointer-events-none absolute inset-x-5 bottom-8 flex justify-center md:bottom-12 short:bottom-5">
        <p className="label bg-ink/80 px-4 py-3 text-center leading-relaxed">
          <span className="pointer-coarse:hidden">
            <span className="text-taxi">W A S D</span> or arrows to drive · <span className="text-taxi">Space</span> to drift · hit every building you can
          </span>
          <span className="pointer-fine:hidden">
            <span className="text-taxi">Hold</span> to drive · <span className="text-taxi">slide</span> to steer · hit every building you can
          </span>
        </p>
      </div>

      <div data-ring aria-hidden="true" className="pointer-events-none absolute top-0 left-0 opacity-0">
        <span className="absolute -top-14 -left-14 size-28 rounded-full border-2 border-bone/50" />
        <span data-knob className="absolute -top-6 -left-6 size-12 rounded-full bg-taxi" />
      </div>

      {result && (
        <div className="absolute inset-0 grid place-items-center bg-ink/60 px-5">
          <div role="alertdialog" aria-labelledby="drive-result" className="w-full max-w-[34rem] border border-bone/20 bg-ink p-6 md:p-10 short:p-5">
            <p className="label text-taxi">{result.all ? "Nothing left standing" : "Time’s up"}</p>
            <p id="drive-result" className="display mt-4 text-[clamp(2.8rem,min(9vw,17svh),6rem)]">
              {result.commits} <span className="text-bone/45">of {result.total}</span>
            </p>
            <p className="serif mt-4 text-[clamp(1.25rem,min(2.4vw,5svh),1.8rem)] leading-[1.1] text-bone/85">
              {result.all
                ? `You flattened the whole year in ${result.seconds.toFixed(1)} seconds.`
                : `commits flattened: ${Math.round((result.commits / result.total) * 100)}% of my year, across ${result.days} ${result.days === 1 ? "day" : "days"}.`}
            </p>
            <div className="mt-7 flex flex-wrap gap-2.5 short:mt-4">
              <button ref={again} type="button" onClick={() => actions.current.begin()} className="label bg-taxi px-5 py-3.5 text-ink transition-transform duration-300 hover:scale-[1.04]">
                Go again
              </button>
              <button type="button" onClick={() => actions.current.leave()} className="label border border-bone/40 px-5 py-3.5 transition-colors duration-300 hover:bg-bone hover:text-ink">
                Back to the page
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
