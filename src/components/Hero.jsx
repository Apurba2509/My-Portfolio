import { useEffect, useRef } from "react";
import { gsap, ScrollTrigger, SplitText, useGSAP, MOTION, finePointer, reducedMotion } from "../lib/gsap";
import { useReady } from "../lib/ready";
import { EYES } from "../lib/eyes";
import { getGL } from "../lib/gl";
import { resetWorld, setWorld } from "../lib/stage";
import { readLetters } from "../lib/world/letters";
import { hero, site } from "../data/content";
import Avatar from "./Avatar";

// Resolves once the hero's fonts are in, or after three seconds, whichever comes first.
function heroFonts() {
  const fonts = document.fonts
    ? Promise.all([
        document.fonts.load('850 100px "Archivo Variable"', site.name),
        document.fonts.load('italic 400 40px "Instrument Serif"', "Building apps"),
        document.fonts.load('400 14px "JetBrains Mono Variable"', "Kolkata"),
      ]).catch(() => {})
    : Promise.resolve();
  return Promise.race([fonts, new Promise((r) => setTimeout(r, 3000))]);
}

export default function Hero() {
  const root = useRef(null);
  const name = useRef(null);
  const canvas = useRef(null);
  const intro = useRef(null);
  const world = useRef(null);
  const endDive = useRef(null);
  const ready = useReady();

  // Size the name to span the width (one line on desktop, a word per line on phones),
  // but never so tall that it crowds the rest of the hero on short screens.
  useEffect(() => {
    const h1 = name.current;
    const wide = () => h1.querySelector("[data-fit]").getBoundingClientRect().width;
    let fitted = 0;
    const fit = () => {
      const style = getComputedStyle(h1);
      const available = root.current.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
      const stacked = window.innerWidth < 640 && window.innerWidth < window.innerHeight;
      h1.style.fontSize = "100px";
      const byWidth = (available / wide()) * 100 * 0.995;
      const byHeight = window.innerHeight * (stacked ? 0.16 : 0.4);
      h1.style.fontSize = `${Math.floor(Math.min(byWidth, byHeight))}px`;
      fitted = wide();
    };
    // On a slow connection the wait below gives up, and the name is first sized in the fallback font.
    const refit = () => {
      if (!fitted || Math.abs(wide() - fitted) < 1) return;
      fit();
      world.current?.refit();
    };
    // Measure only once the real fonts are in. Sizing against the fallback font and again when
    // the web font arrived made the letters jump, which Google counts as layout shift (CLS).
    // The hero stays hidden until then (see .fonts-pending in index.css).
    let ro;
    let cancelled = false;
    heroFonts().then(() => {
      if (cancelled) return;
      fit();
      document.documentElement.classList.remove("fonts-pending");
      ro = new ResizeObserver(fit);
      ro.observe(root.current);
      document.fonts?.ready.then(refit);
    });
    document.fonts?.addEventListener("loadingdone", refit);
    return () => {
      cancelled = true;
      document.fonts?.removeEventListener("loadingdone", refit);
      ro?.disconnect();
    };
  }, []);

  useGSAP(
    () => {
      const q = gsap.utils.selector(root);
      const html = document.documentElement;
      const mm = gsap.matchMedia();

      mm.add(MOTION, () => {
        const words = SplitText.create(q("[data-statement]"), { type: "words", wordsClass: "st-word", mask: "words", aria: "none" }).words;
        const details = q("[data-meta]");
        const skipped = html.classList.contains("skip-intro");

        // The world needs WebGL2 on a real graphics card. Asking for the context now settles it.
        if (getGL(canvas.current, { antialias: true, alpha: false })) {
          html.classList.add("dive");
          if (!skipped) {
            // Plays when the loader hands over (see the effect below), once the name has formed.
            intro.current = gsap
              .timeline({ paused: true, delay: 1.7 })
              .from(document.querySelector("header"), { autoAlpha: 0, duration: 1, ease: "power2.out" }, 0)
              .from(details, { y: 18, autoAlpha: 0, duration: 1, stagger: 0.07, ease: "power3.out" }, 0)
              .from(words, { yPercent: 118, duration: 1.2, stagger: 0.035, ease: "expo.out" }, 0.1);
          }
          // Scrolling flies through the letters, into the eye and out of the other side. The next
          // section is already waiting underneath, showing the same zero in the same place.
          const land = (self) => html.classList.toggle("landed", self.progress === 1);
          const over = gsap.timeline({ paused: true }).to(q("[data-over]"), { autoAlpha: 0, y: -50, stagger: 0.12, duration: 0.5, ease: "power1.in" });
          const pin = ScrollTrigger.create({
            trigger: root.current,
            start: "top top",
            end: () => `+=${window.innerHeight * 2.1}`,
            pin: true,
            onUpdate: (self) => {
              world.current?.setDive(self.progress);
              over.progress(Math.min(1, self.progress / 0.13));
              land(self);
            },
            onRefresh: land,
          });
          endDive.current = () => {
            pin.kill(true);
            over.progress(0);
            html.classList.remove("dive", "landed");
          };
          return () => endDive.current?.();
        }

        // Without it, the flat hero: letters rise into place and drift apart as you scroll away.
        const chars = SplitText.create(q("[data-word]"), { type: "chars", aria: "none" }).chars;
        const unmask = () => gsap.set(q("[data-word]"), { overflow: "visible" });
        if (skipped) unmask();
        else {
          intro.current = gsap
            .timeline({ paused: true, onComplete: unmask })
            .from(chars, { yPercent: 118, duration: 1.5, stagger: 0.05, ease: "expo.out" })
            .from(details, { y: 18, autoAlpha: 0, duration: 1, stagger: 0.07, ease: "power3.out" }, 0.25)
            .from(words, { yPercent: 118, duration: 1.2, stagger: 0.035, ease: "expo.out" }, 0.3)
            .from(q("[data-sun]"), { scale: 0, duration: 1.6, ease: "expo.out" }, 0.3)
            .from(q("[data-face]"), { yPercent: 18, autoAlpha: 0, duration: 1.6, ease: "expo.out" }, 0.45);
        }
        const lift = chars.map((_, i) => 0.25 + ((i * 7) % 5) * 0.12);
        const fontPx = () => parseFloat(getComputedStyle(name.current).fontSize);
        gsap
          .timeline({ scrollTrigger: { trigger: root.current, start: "top top", end: "bottom top", scrub: true, invalidateOnRefresh: true } })
          .to(chars, { y: (i) => -lift[i] * fontPx(), ease: "none" }, 0)
          .to(name.current, { autoAlpha: 0.15, ease: "power1.in" }, 0)
          .to(q("[data-over]"), { y: -60, autoAlpha: 0, ease: "none" }, 0)
          .to(q("[data-avatar-wrap]"), { y: () => -window.innerHeight * 0.18, ease: "none" }, 0);
        if (!finePointer()) return;
        gsap.set(chars, { transformOrigin: "50% 100%" });
        const stretch = chars.map((c) => gsap.quickTo(c, "scaleY", { duration: 0.6, ease: "power3" }));
        const move = (e) =>
          chars.forEach((c, i) => {
            const r = c.getBoundingClientRect();
            const d = Math.hypot(e.clientX - (r.left + r.width / 2), (e.clientY - r.bottom) * 0.5);
            stretch[i](1 + Math.max(0, 1 - d / 280) * 0.3);
          });
        const leave = () => stretch.forEach((s) => s(1));
        const h1 = name.current;
        h1.addEventListener("pointermove", move);
        h1.addEventListener("pointerleave", leave);
        return () => {
          h1.removeEventListener("pointermove", move);
          h1.removeEventListener("pointerleave", leave);
        };
      });
    },
    { scope: root }
  );

  // Build the world behind the loader, or once the page is idle on repeat visits.
  useEffect(() => {
    const html = document.documentElement;
    if (reducedMotion() || !html.classList.contains("dive")) {
      setWorld(null);
      return;
    }
    const section = root.current;
    let stopped = false;
    let idle = 0;

    const layout = () => {
      const letters = readLetters(name.current.querySelector("[data-fit]"), section);
      const box = section.querySelector("[data-avatar-wrap]");
      const frame = section.getBoundingClientRect();
      const avatar = box.getBoundingClientRect();
      return {
        letters,
        avatar: { x: avatar.left - frame.left, y: avatar.top - frame.top, w: avatar.width },
        floor: Math.max(...letters.map((l) => l.y)),
      };
    };
    const at = (e) => {
      const r = section.getBoundingClientRect();
      return [e.clientX - r.left, e.clientY - r.top];
    };
    const move = (e) => world.current?.point(...at(e));
    const touch = (e) => e.touches[0] && move(e.touches[0]);
    const leave = () => world.current?.leave();
    const lift = (e) => e.pointerType !== "mouse" && leave();
    const click = (e) => {
      if (!e.target.closest("a, button")) world.current?.hit(...at(e));
    };

    const listeners = [
      [window, "pointermove", move],
      [window, "touchmove", touch],
      [window, "touchend", leave],
      [section, "pointerup", lift],
      [section, "click", click],
      [html, "mouseleave", leave],
    ];
    const tearDown = () => {
      listeners.forEach(([target, type, handler]) => target.removeEventListener(type, handler));
      world.current?.destroy();
      world.current = null;
      section.classList.remove("alive");
    };
    // Something broke for good: back to the flat hero, which was there all along.
    const giveUp = () => {
      tearDown();
      endDive.current?.();
      endDive.current = null;
      ScrollTrigger.refresh();
      setWorld(null);
    };
    const build = async () => {
      const [{ createWorld }] = await Promise.all([import("../lib/world"), heroFonts()]);
      if (stopped) return;
      const made = await createWorld(canvas.current, { layout, eyes: EYES, onFail: giveUp });
      if (stopped) return made?.destroy();
      if (!made) return giveUp();
      world.current = made;
      made.setDive(ScrollTrigger.getAll().find((t) => t.trigger === section)?.progress ?? 0);
      section.classList.add("alive");
      listeners.forEach(([target, type, handler]) => target.addEventListener(type, handler, { passive: true }));
      setWorld(made);
    };
    const start = () =>
      build().catch((error) => {
        console.warn("World skipped:", error.message);
        if (!stopped) giveUp();
      });
    // Phones take the graphics context away in the background. Show the flat hero until it's back.
    const lost = (e) => {
      e.preventDefault();
      tearDown();
    };
    const surface = canvas.current;
    surface.addEventListener("webglcontextlost", lost);
    surface.addEventListener("webglcontextrestored", start);
    if (html.classList.contains("skip-intro")) idle = window.requestIdleCallback ? requestIdleCallback(start, { timeout: 900 }) : setTimeout(start, 200);
    else start();
    return () => {
      stopped = true;
      if (window.cancelIdleCallback) cancelIdleCallback(idle);
      surface.removeEventListener("webglcontextlost", lost);
      surface.removeEventListener("webglcontextrestored", start);
      tearDown();
      resetWorld();
    };
  }, []);

  useEffect(() => {
    if (ready) intro.current?.play();
  }, [ready]);

  const blowUp = () => {
    const r = name.current.querySelector("[data-fit]").getBoundingClientRect();
    const frame = root.current.getBoundingClientRect();
    world.current?.hit(r.left - frame.left + r.width * (0.3 + Math.random() * 0.4), r.top - frame.top + r.height * 0.6, 99);
  };

  return (
    <section
      id="top"
      ref={root}
      data-theme="dark"
      aria-label="Intro"
      className="hero relative grid h-[100svh] min-h-[540px] short:min-h-0 grid-cols-[minmax(0,1fr)] grid-rows-[auto_minmax(0,1fr)_auto] overflow-clip bg-ink text-bone"
    >
      <canvas ref={canvas} aria-hidden="true" className="hero-world absolute inset-0 h-full w-full" />

      {/* On a phone held sideways there is only room for the nav up here. */}
      <div data-over className="relative z-10 short:h-14">
        <div className="grid grid-cols-2 short:hidden gap-x-6 gap-y-4 px-5 pt-20 md:grid-cols-12 md:px-10 md:pt-[clamp(4rem,10.5svh,7rem)]">
          {hero.meta.map((m, i) => (
            <div key={m.k} data-meta className="md:col-span-3">
              <p className="label text-mute">
                ({String(i + 1).padStart(2, "0")}) {m.k}
              </p>
              <p className="mt-1.5 text-[14px] leading-snug md:text-[15px]">{m.v}</p>
            </div>
          ))}
          <div data-meta className="md:col-span-3 md:justify-self-end">
            <p className="label text-mute">(04) Status</p>
            <p className="mt-1.5 flex items-center gap-2 text-[14px] leading-snug md:text-[15px]">
              <span className="relative flex size-2">
                <span className="absolute inset-0 animate-ping rounded-full bg-taxi opacity-70 motion-reduce:animate-none" />
                <span className="relative size-2 rounded-full bg-taxi" />
              </span>
              {site.available}
            </p>
          </div>
        </div>
      </div>

      <div className="relative flex min-h-0 items-start px-5 pt-4 sm:items-center sm:pt-0 md:px-10">
        <div data-over className="relative z-10">
          <p
            data-statement
            className="serif max-w-[11ch] text-[clamp(2.1rem,min(6.4vw,6.2svh),3.4rem)] leading-[0.98] sm:max-w-[13ch] sm:text-[clamp(1.8rem,min(4.6vw,7.4svh),5.6rem)] lg:max-w-[16ch] short:max-w-[17ch] short:text-[1.75rem]"
          >
            Building apps, cloud & communities — from zero to one.
          </p>
          <div data-meta className="hero-play mt-5 flex-wrap gap-2.5 short:mt-3">
            <button type="button" onClick={blowUp} className="label bg-taxi px-4 py-3 text-ink transition-transform duration-300 hover:scale-[1.05]">
              Smash my name
            </button>
          </div>
        </div>

        {/* The cartoon me: eyes follow your cursor. Shoulders tuck in behind the giant name. */}
        <div
          data-avatar-wrap
          className="hero-flat absolute right-[-8%] bottom-[-16%] aspect-[1128/1146] h-[84%] sm:right-[3vw] sm:bottom-[calc(min(128%,62vw)*-0.265)] sm:h-[min(128%,62vw)] short:bottom-[-42%] short:h-[150%]"
        >
          <Avatar />
        </div>
      </div>

      <h1
        ref={name}
        aria-label={`${site.name} — ${site.role} in ${site.city}`}
        className="display hero-name pointer-events-none relative z-10 px-5 pb-3 md:px-10 md:pb-5"
      >
        <span data-fit aria-hidden="true" className="hero-flat inline-block whitespace-nowrap">
          <span data-word className="word-mask pointer-events-auto block sm:inline-block landscape:inline-block">
            {site.first}
          </span>{" "}
          <span data-word className="word-mask pointer-events-auto block sm:inline-block landscape:inline-block">
            {site.last}
          </span>
        </span>
        <span className="sr-only">
          {" "}
          — {site.role} in {site.city}
        </span>
      </h1>
    </section>
  );
}
