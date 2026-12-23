import { useRef } from "react";
import { gsap, ScrollTrigger, useGSAP, MOTION } from "../lib/gsap";
import { readTrip } from "../lib/trip";
import { site } from "../data/content";
import { contributions } from "../data/contributions";

const buildings = contributions.counts.filter(Boolean).length;
// The barcode is the last ten weeks on GitHub: busier days get thicker bars.
const BARS = [];
let barcodeWidth = 0;
for (const count of contributions.counts.slice(-70)) {
  const width = Math.min(count, 5) + 0.9;
  BARS.push({ x: barcodeWidth, width });
  barcodeWidth += width + 1.5;
}
const EDGE = "polygon(" + Array.from({ length: 41 }, (_, i) => `${i * 2.5}% ${i % 2 ? "100%" : "calc(100% - 7px)"}`).reverse().join(", ") + ", 0 0, 100% 0)";

// The ride ends here, so the taxi prints a receipt. The numbers are from this very visit.
export default function Receipt() {
  const root = useRef(null);

  useGSAP(
    () => {
      const q = gsap.utils.selector(root);
      const [distance, time] = [q("[data-distance]")[0], q("[data-time]")[0]];
      const update = () => {
        const trip = readTrip();
        distance.textContent = trip.distance;
        time.textContent = trip.time;
      };
      let timer = 0;
      const watch = ScrollTrigger.create({
        trigger: root.current,
        start: "top bottom",
        end: "bottom top",
        onToggle: (self) => {
          clearInterval(timer);
          if (self.isActive) timer = setInterval(update, 500);
          update();
        },
      });
      const mm = gsap.matchMedia();
      mm.add(MOTION, () => {
        // Feeds out line by line, like a thermal printer.
        gsap.from(q("[data-paper]"), { yPercent: -78, duration: 2.2, ease: "steps(24)", scrollTrigger: { trigger: root.current, start: "top 82%", once: true } });
      });
      return () => {
        clearInterval(timer);
        watch.kill();
      };
    },
    { scope: root }
  );

  const row = "flex justify-between gap-6";
  return (
    <div ref={root} aria-hidden="true" className="w-[270px] rotate-[2.5deg] font-mono text-[12px] leading-[1.7] text-ink">
      <div className="relative z-10 -mx-3 h-3 rounded-full bg-ink shadow-[inset_0_-3px_0_rgb(255_255_255/0.12)]" />
      <div className="-mt-1.5 overflow-clip px-1 pb-4">
        <div data-paper className="bg-bone px-5 pt-7 pb-6" style={{ clipPath: EDGE }}>
          <p className="display text-center text-[2rem] [word-spacing:0.12em]">Trip receipt</p>
          <p className="mt-1 text-center">{site.name}, Kolkata</p>
          <div className="my-3 border-t border-dashed border-ink/50" />
          <p className={row}>
            <span>From</span> <span>0.00</span>
          </p>
          <p className={row}>
            <span>To</span> <span>1.00</span>
          </p>
          <p className={row}>
            <span>You scrolled</span> <span data-distance className="tabular">0.00 m</span>
          </p>
          <p className={row}>
            <span>Time</span> <span data-time className="tabular">00:00</span>
          </p>
          <p className={row}>
            <span>Buildings passed</span> <span>{buildings}</span>
          </p>
          <div className="my-3 border-t border-dashed border-ink/50" />
          <p className={`${row} text-[15px] font-bold`}>
            <span>Fare</span> <span>₹0.00</span>
          </p>
          <p className={row}>
            <span>Tip</span> <span>say hello ↓</span>
          </p>
          <svg viewBox={`0 0 ${barcodeWidth} 30`} preserveAspectRatio="none" className="mt-5 h-11 w-full">
            {BARS.map((bar) => (
              <rect key={bar.x} {...bar} height="30" fill="var(--color-ink)" />
            ))}
          </svg>
          <p className="mt-1.5 text-center text-[10px] tracking-[0.08em]">MY LAST 70 DAYS ON GITHUB</p>
        </div>
      </div>
    </div>
  );
}
