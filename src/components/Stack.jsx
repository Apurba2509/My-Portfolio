import { useRef } from "react";
import { gsap, useGSAP, MOTION, reducedMotion } from "../lib/gsap";
import { whenNear } from "../lib/gl";
import { play } from "../lib/sound";
import { stack } from "../data/content";
import SplitReveal from "./SplitReveal";

// The page's zero turns into a phone, a cloud and a chip as you scroll: what I build with, what I
// ship on and what I tinker with. The particles are simulated on the GPU (see src/lib/particles).
export default function Stack() {
  const root = useRef(null);

  useGSAP(
    (_, contextSafe) => {
      const q = gsap.utils.selector(root);
      const canvas = q("[data-canvas]")[0];
      const engine = q("[data-engine]")[0];
      const panels = q("[data-panel]");
      const state = { stage: 0 };
      let sculpture = null;
      const mm = gsap.matchMedia();

      mm.add(MOTION, () => {
        const tl = gsap.timeline({
          defaults: { ease: "none" },
          scrollTrigger: {
            trigger: root.current,
            start: "top top",
            end: () => `+=${window.innerHeight * (window.innerWidth < 768 ? 3 : 3.8)}`,
            pin: true,
            scrub: 0.5,
          },
          onUpdate: () => sculpture?.setStage(state.stage),
        });
        tl.to({}, { duration: 0.35 });
        panels.forEach((panel, i) => {
          const from = i ? panels[i - 1] : q("[data-intro]")[0];
          const at = tl.duration();
          tl.to(state, { stage: i + 1, duration: 1 }, at)
            .to(from, { autoAlpha: 0, y: -60, duration: 0.35, ease: "power2.in" }, at)
            .fromTo(panel, { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.2 }, at + 0.5)
            .from(panel.querySelectorAll("[data-item]"), { yPercent: 105, duration: 0.45, stagger: 0.035, ease: "power3.out" }, at + 0.5)
            .to({}, { duration: 0.55 });
        });
      });

      if (reducedMotion()) return;
      const build = async () => {
        const { createSculpture } = await import("../lib/particles");
        // Add ?renderer=webgl to the address to see the fallback.
        const renderer = new URLSearchParams(window.location.search).get("renderer");
        sculpture = await createSculpture(canvas, { renderer });
        sculpture.setStage(state.stage);
        engine.textContent = `${sculpture.count.toLocaleString("en-US")} particles · ${sculpture.label}`;
        gsap.to(canvas, { autoAlpha: 1, duration: 1 });
        return () => sculpture.destroy();
      };
      const stop = whenNear(root.current, build, { canvas, onFail: () => (engine.parentElement.hidden = true) });

      const move = (e) => {
        const r = canvas.getBoundingClientRect();
        sculpture?.point(((e.clientX - r.left) / r.width) * 2 - 1, 1 - ((e.clientY - r.top) / r.height) * 2);
      };
      const down = contextSafe((e) => {
        move(e);
        sculpture?.burst();
        play("burst");
      });
      const leave = () => sculpture?.leave();
      const lift = (e) => e.pointerType !== "mouse" && leave();
      const over = (e) => e.target.closest?.("[data-tool]") && sculpture?.stir();
      const el = root.current;
      el.addEventListener("pointermove", move);
      el.addEventListener("pointerdown", down);
      el.addEventListener("pointerup", lift);
      el.addEventListener("pointercancel", lift);
      el.addEventListener("pointerleave", leave);
      el.addEventListener("pointerover", over);
      return () => {
        stop();
        el.removeEventListener("pointermove", move);
        el.removeEventListener("pointerdown", down);
        el.removeEventListener("pointerup", lift);
        el.removeEventListener("pointercancel", lift);
        el.removeEventListener("pointerleave", leave);
        el.removeEventListener("pointerover", over);
      };
    },
    { scope: root }
  );

  return (
    <section
      id="stack"
      ref={root}
      data-theme="dark"
      aria-labelledby="stack-title"
      className="relative overflow-clip bg-ink text-bone motion-safe:h-[100svh] motion-safe:min-h-[500px] motion-safe:short:min-h-0 motion-reduce:py-28"
    >
      <canvas data-canvas aria-hidden="true" className="absolute inset-0 h-full w-full opacity-0 motion-reduce:hidden" />

      <div className="pointer-events-none relative flex h-full flex-col px-5 md:px-10">
        <p className="label pt-24 text-mute md:pt-28 short:pt-16">0.8 — Stack</p>

        <div className="relative min-h-0 flex-1">
          <div data-intro className="inset-x-0 bottom-20 motion-safe:absolute sm:bottom-10 md:bottom-16">
            <SplitReveal as="h2" id="stack-title" className="display text-[clamp(4rem,min(12vw,24svh),12.5rem)]">
              Tools of
              {" "}<br />
              the trade
            </SplitReveal>
          </div>

          {stack.map((row, i) => (
            <div key={row.label} data-panel className="inset-x-0 bottom-20 motion-safe:absolute motion-reduce:mt-14 sm:bottom-10 md:bottom-12">
              <h3 className="label text-taxi">
                ({String(i + 1).padStart(2, "0")}) {row.label}
              </h3>
              <ul className="display mt-3 flex flex-wrap gap-x-[0.32em] text-[clamp(2.1rem,min(10.5vw,6.2svh),3.4rem)] leading-[0.98] md:mt-4 md:block md:text-[clamp(2.1rem,min(5.4vw,6.9svh),5.6rem)] short:flex short:max-w-[52vw]">
                {row.items.map((item, j) => (
                  <li key={item} className="overflow-clip pt-[0.08em]">
                    <span
                      data-item
                      data-tool
                      className={`pointer-events-auto inline-block pr-2 transition-colors duration-200 hover:text-taxi ${j % 2 ? "text-bone/40" : ""}`}
                    >
                      {item}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>

        <div aria-hidden="true" className="label absolute right-5 bottom-5 left-5 flex justify-between gap-4 text-mute motion-reduce:hidden md:right-10 md:bottom-8 md:left-auto md:block md:text-right">
          <p data-engine className="text-bone/80" />
          <p>
            <span className="pointer-coarse:hidden">Push them. Click to burst.</span>
            <span className="pointer-fine:hidden">Tap to burst.</span>
          </p>
        </div>
      </div>
    </section>
  );
}
