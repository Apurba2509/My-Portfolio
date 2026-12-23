import { lazy, Suspense, useCallback, useEffect, useRef, useState } from "react";
import { gsap, ScrollTrigger, useGSAP, MOTION, reducedMotion } from "../lib/gsap";
import { whenNear } from "../lib/gl";
import { getLenis } from "../lib/smooth";
import { hum, play } from "../lib/sound";
import { city, site } from "../data/content";
import { contributions } from "../data/contributions";
import SplitReveal from "./SplitReveal";

const loadDrive = () => import("./Drive");
const Drive = lazy(loadDrive);

const LIVE = `https://github-contributions-api.jogruber.de/v4/${site.handle}?y=last`;
const total = contributions.counts.reduce((a, b) => a + b, 0);
const active = contributions.counts.filter(Boolean).length;
const busiest = Math.max(...contributions.counts);
const format = (date, options) => date.toLocaleDateString("en-GB", { timeZone: "UTC", ...options });
const monthName = (date) => date.toLocaleDateString("en-US", { timeZone: "UTC", month: "short" });

// The same year, fresh from GitHub. Returns null if the numbers don't look right.
async function fetchLive() {
  const response = await fetch(LIVE, { signal: AbortSignal.timeout(8000) });
  if (!response.ok) return null;
  const days = (await response.json()).contributions;
  if (!Array.isArray(days) || days.length < 300 || !days.every((d) => Number.isFinite(d.count))) return null;
  const lead = new Date(`${days[0].date}T00:00:00Z`).getUTCDay();
  const from = new Date(Date.parse(`${days[0].date}T00:00:00Z`) - lead * 86400000).toISOString().slice(0, 10);
  return { from, counts: [...Array(lead).fill(0), ...days.map((d) => d.count)] };
}

export default function City() {
  const root = useRef(null);
  const button = useRef(null);
  const track = useRef(null); // The stretch of scroll the city is pinned for.
  const [ready, setReady] = useState(null); // The scene, once there is one to drive in.
  const [driving, setDriving] = useState(false);
  const atWheel = useRef(false);

  const start = () => {
    // Settle into the pinned section first, so the city fills the screen.
    const y = gsap.utils.clamp(track.current.start + 2, track.current.end - 2, window.scrollY);
    getLenis()?.scrollTo(y, { immediate: true, force: true });
    ScrollTrigger.update();
    atWheel.current = true;
    setDriving(true);
  };
  const leave = useCallback(() => {
    atWheel.current = false;
    setDriving(false);
  }, []);
  const drove = useRef(false);
  useEffect(() => {
    if (driving) drove.current = true;
    else if (drove.current) {
      gsap.fromTo(root.current.querySelector("[data-canvas]"), { opacity: 0 }, { opacity: 1, duration: 0.6, ease: "power2.out" });
      button.current?.focus({ preventScroll: true });
    }
  }, [driving]);

  useGSAP(
    (_, contextSafe) => {
      const q = gsap.utils.selector(root);
      const one = (name) => q(`[data-${name}]`)[0];
      const [canvas, tip, month, yearText, count, sum, live] = ["canvas", "tip", "month", "year", "count", "sum", "live"].map(one);
      let scene = null;
      let progress = 0;
      let pin = null;

      // The counters follow the taxi, so they only change when it reaches a new week.
      let shown = "";
      const onFrame = ({ week, year, speed, onBridge }) => {
        hum(speed);
        const key = onBridge ? "bridge" : `${week}/${year.total}`;
        if (key === shown) return;
        shown = key;
        const now = year.weeks[Math.max(week, 0)];
        month.textContent = onBridge ? "Howrah" : monthName(now.date);
        yearText.textContent = onBridge ? "Bridge" : now.date.getUTCFullYear();
        count.textContent = onBridge ? 0 : now.total;
        sum.textContent = year.total;
      };

      const mm = gsap.matchMedia();
      mm.add(MOTION, () => {
        pin = ScrollTrigger.create({
          trigger: root.current,
          start: "top top",
          end: () => `+=${window.innerHeight * (window.innerWidth < 768 ? 3.2 : 4)}`,
          pin: true,
          onUpdate: (self) => {
            progress = self.progress;
            scene?.setProgress(progress);
          },
        });
        gsap
          .timeline({ scrollTrigger: { trigger: root.current, start: "top top", end: "+=70%", scrub: 0.5 } })
          .to(one("title"), { y: -80, autoAlpha: 0, duration: 0.45, ease: "power1.in" }, 0.1)
          .from(one("hud"), { y: 40, autoAlpha: 0, duration: 0.4, ease: "power2.out" }, 0.6);
        track.current = pin;
        return () => pin.kill();
      });

      // Without a scene there is nothing to drive through, so the section scrolls by like any other.
      const onFail = () => {
        pin?.kill(true);
        one("hud").hidden = true;
        ScrollTrigger.refresh();
      };
      const build = async () => {
        const { createCity } = await import("../lib/city");
        scene = await createCity(canvas, contributions, { onFrame });
        scene.setProgress(progress);
        if (reducedMotion()) scene.still(1);
        else {
          scene.start();
          loadDrive().then(() => setReady(scene), () => {});
        }
        gsap.to(canvas, { autoAlpha: 1, duration: 1.2, ease: "power2.out" });
        fetchLive()
          .then((data) => {
            if (!data) return;
            scene.load(data);
            if (reducedMotion()) scene.still(1);
            live.textContent = "Live from GitHub";
          })
          .catch(() => {});
        return () => {
          setReady(null);
          leave();
          scene.destroy();
        };
      };
      const stop = whenNear(root.current, build, { canvas, onFail });

      // Hovering (or tapping) a building says which day it is.
      const move = contextSafe((e) => {
        if (!scene || atWheel.current) return;
        const r = canvas.getBoundingClientRect();
        const x = e.clientX - r.left;
        const y = e.clientY - r.top;
        const day = scene.point((x / r.width) * 2 - 1, 1 - (y / r.height) * 2);
        tip.style.opacity = day ? 1 : 0;
        if (!day) return;
        tip.firstChild.textContent = format(day.date, { weekday: "short", day: "numeric", month: "short", year: "numeric" });
        tip.lastChild.textContent = `${day.count} contribution${day.count === 1 ? "" : "s"}`;
        tip.style.transform = `translate(${Math.min(x + 18, r.width - tip.offsetWidth - 12)}px, ${Math.max(y - tip.offsetHeight - 14, 12)}px)`;
      });
      const honk = (e) => {
        if (atWheel.current || e.target.closest("button")) return;
        move(e);
        play("horn");
      };
      const leave = () => {
        tip.style.opacity = 0;
        scene?.leave();
      };
      const el = root.current;
      el.addEventListener("pointermove", move);
      el.addEventListener("pointerdown", honk);
      el.addEventListener("pointerleave", leave);
      return () => {
        stop();
        el.removeEventListener("pointermove", move);
        el.removeEventListener("pointerdown", honk);
        el.removeEventListener("pointerleave", leave);
      };
    },
    { scope: root, dependencies: [leave] }
  );

  return (
    <section
      id="city"
      ref={root}
      data-theme="dark"
      aria-labelledby="city-title"
      className="relative h-[100svh] min-h-[500px] short:min-h-0 overflow-clip bg-ink text-bone"
    >
      <canvas data-canvas aria-hidden="true" className="absolute inset-0 h-full w-full opacity-0" />
      <div className="pointer-events-none absolute inset-0 bg-[linear-gradient(to_bottom,transparent_72%,color-mix(in_srgb,var(--color-ink)_82%,transparent)_100%)]" />

      <div data-title data-parked className="pointer-events-none relative px-5 pt-24 md:px-10 md:pt-28 short:pt-16">
        <p className="label text-mute">0.5 — GitHub, live</p>
        <SplitReveal as="h2" id="city-title" className="display mt-5 text-[clamp(4rem,min(12vw,21svh),12.5rem)]">
          Commit
          {" "}<br />
          city
        </SplitReveal>
        <p className="serif mt-6 max-w-[20ch] md:max-w-[27ch] short:mt-4 short:max-w-[34ch] text-[clamp(1.35rem,min(2vw,3.6svh),2.1rem)] leading-[1.08] text-bone/90">{city.intro}</p>
        <p className="label mt-5 max-w-[22ch] text-bone/70 motion-reduce:hidden md:max-w-none">
          Scroll to ride along<span className="pointer-coarse:hidden"> · hover a building for its day</span>
          <span className="pointer-fine:hidden"> · tap a building for its day</span>
        </p>
      </div>

      <p className="sr-only">
        In the last year {site.name} made {total} contributions on GitHub across {active} active days, with {busiest} on the busiest day.
      </p>

      <div data-hud data-parked aria-hidden="true" className="pointer-events-none absolute inset-x-0 bottom-0 flex items-end justify-between gap-6 px-5 pb-5 md:px-10 md:pb-8">
        <p className="display text-[clamp(3.2rem,9vw,8.5rem)]">
          <span data-month>Howrah</span> <span data-year className="label bg-ink/70 px-1 align-top text-taxi md:text-sm">Bridge</span>
        </p>
        <div className="label -mr-3 bg-ink/70 px-3 py-2 text-right">
          <p className="flex items-center justify-end gap-2 text-mute">
            <span className="blink size-1.5 rounded-full bg-taxi" />
            <span data-live>From GitHub</span>
          </p>
          <p className="mt-1.5 text-[1.05rem] tabular md:text-xl">
            <span data-count className="text-taxi">
              0
            </span>{" "}
            / <span data-sum>{total}</span>
          </p>
          <p className="mt-1 text-mute">contributions this year</p>
        </div>
      </div>

      {ready && (
        <button
          ref={button}
          type="button"
          data-parked
          onClick={start}
          className="label absolute right-5 bottom-28 z-10 bg-taxi px-4 py-3 text-ink transition-transform duration-300 hover:scale-[1.05] motion-reduce:hidden md:right-10 md:bottom-36 short:bottom-24"
        >
          Take the wheel
        </button>
      )}
      {ready && driving && (
        <Suspense fallback={null}>
          <Drive scene={ready} onLeave={leave} />
        </Suspense>
      )}

      <div
        data-tip
        aria-hidden="true"
        className="label pointer-events-none absolute top-0 left-0 z-10 bg-taxi px-3 py-2 whitespace-nowrap text-ink opacity-0 transition-opacity duration-200"
      >
        <span className="block" />
        <span className="block font-bold" />
      </div>
    </section>
  );
}
