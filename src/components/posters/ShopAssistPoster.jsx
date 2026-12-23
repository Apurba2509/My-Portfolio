import { useRef } from "react";
import { gsap, useGSAP, MOTION, playWhileVisible, rng } from "../../lib/gsap";
import Hud from "./Hud";
import PosterHud from "./PosterHud";

// The same request in both languages, and what the shop answers.
const TURNS = [
  { ask: "headphones under 3000", reply: "Found one under ₹3,000:", order: "Order it" },
  { ask: "3000 से कम के हेडफ़ोन दिखाओ", reply: "₹3,000 से कम में एक मिला:", order: "ऑर्डर करें" },
];
const NODES = [
  { x: 40, name: "Lex", job: "understands" },
  { x: 232, name: "Lambda", job: "does the work" },
  { x: 424, name: "DynamoDB", job: "remembers" },
];
const NODE = { w: 136, h: 56, y: 240 };
const r = rng(16);
const BARS = Array.from({ length: 21 }, (_, i) => 7 + 25 * Math.sin((i / 20) * Math.PI) * (0.45 + 0.55 * r()));
const SANS = "Archivo Variable, Nirmala UI, Noto Sans Devanagari, Kohinoor Devanagari, sans-serif";

// Someone asks out loud, the request runs through AWS, and the answer comes back. Then again in Hindi.
export default function ShopAssistPoster() {
  const ref = useRef(null);

  useGSAP(
    () => {
      const q = gsap.utils.selector(ref);
      const mm = gsap.matchMedia();
      mm.add(MOTION, () => {
        const bars = q("[data-bar]");
        const [dot] = q("[data-dot]");
        const talk = gsap.timeline({ repeat: -1 });
        gsap.set(q("[data-turn]"), { autoAlpha: 0 });
        gsap.set(q("[data-lit]"), { opacity: 0 });
        gsap.set(dot, { autoAlpha: 0 });

        q("[data-turn]").forEach((turn, i) => {
          const at = i * 6.4;
          const inTurn = gsap.utils.selector(turn);
          talk
            .set(turn, { autoAlpha: 1 }, at)
            .from(inTurn("[data-ask]"), { scale: 0, transformOrigin: "100% 50%", duration: 0.5, ease: "back.out(1.6)" }, at)
            .from(inTurn("[data-word]"), { opacity: 0, duration: 0.05, stagger: 0.17 }, at + 0.3)
            .to(bars, { scaleY: () => gsap.utils.random(0.25, 1.35), transformOrigin: "50% 50%", duration: 0.13, repeat: 9, repeatRefresh: true, yoyo: true, stagger: { each: 0.012, from: "center" }, ease: "sine.inOut" }, at + 0.1)
            .to(bars, { scaleY: 0.12, transformOrigin: "50% 50%", duration: 0.25 }, at + 1.7)
            // The request: out of the bubble, through each service, and back out as the answer.
            .set(dot, { autoAlpha: 1, x: 492, y: 198 }, at + 1.75)
            .to(dot, { keyframes: [{ y: 219, duration: 0.12 }, { x: 108, duration: 0.42 }, { y: 240, duration: 0.12 }], ease: "none" }, at + 1.75);
          NODES.forEach((node, n) => {
            const when = at + 2.42 + n * 0.5;
            if (n) talk.fromTo(dot, { x: NODES[n - 1].x + NODE.w, y: 268 }, { x: node.x, y: 268, duration: 0.2, ease: "none", immediateRender: false }, when - 0.2);
            talk.to(q("[data-lit]")[n], { opacity: 1, duration: 0.08 }, when).to(q("[data-lit]")[n], { opacity: 0, duration: 0.5 }, when + 0.6);
          });
          talk
            .fromTo(dot, { x: 492, y: 296 }, { keyframes: [{ y: 318, duration: 0.12 }, { x: 214, duration: 0.3 }, { y: 340, duration: 0.12 }], ease: "none", immediateRender: false }, at + 3.75)
            .set(dot, { autoAlpha: 0 }, at + 4.29)
            .from(inTurn("[data-reply]"), { scale: 0, transformOrigin: "0% 0%", duration: 0.55, ease: "back.out(1.4)" }, at + 4.27)
            .from(inTurn("[data-order]"), { scale: 0, transformOrigin: "50% 50%", duration: 0.4, ease: "back.out(2.4)" }, at + 4.75)
            .to(turn, { autoAlpha: 0, duration: 0.25 }, at + 6.15);
        });
        playWhileVisible(ref.current, [talk]);
      });
    },
    { scope: ref }
  );

  return (
    <div ref={ref} className="absolute inset-0 bg-[#0a0a09]" aria-hidden="true">
      <svg viewBox="0 0 600 600" preserveAspectRatio="xMidYMid slice" className="absolute inset-0 h-full w-full">
        {/* The voice */}
        <g fill="var(--color-taxi)">
          {BARS.map((h, i) => (
            <rect key={i} data-bar x={40 + i * 6.4} y={173 - h * 0.8} width="3" height={h * 1.6} />
          ))}
        </g>

        {/* The way through AWS */}
        <g fill="none" stroke="var(--color-bone)" strokeOpacity="0.28" strokeWidth="1.5">
          <path d="M492 198 V219 H108 V240" />
          <path d="M176 268 H232 M368 268 H424" />
          <path d="M492 296 V318 H214 V340" />
        </g>
        {NODES.map((node) => (
          <g key={node.name} transform={`translate(${node.x} ${NODE.y})`}>
            <rect width={NODE.w} height={NODE.h} fill="#0a0a09" stroke="var(--color-bone)" strokeOpacity="0.45" strokeWidth="1.5" />
            <Hud x="14" y="25" size={13} opacity={0.95}>
              {node.name}
            </Hud>
            <Hud x="14" y="43" size={10} opacity={0.5}>
              {node.job}
            </Hud>
            <g data-lit opacity="0">
              <rect width={NODE.w} height={NODE.h} fill="var(--color-taxi)" />
              <Hud x="14" y="25" size={13} opacity={1} fill="#0a0a09">
                {node.name}
              </Hud>
              <Hud x="14" y="43" size={10} opacity={0.7} fill="#0a0a09">
                {node.job}
              </Hud>
            </g>
          </g>
        ))}
        <circle data-dot r="5.5" fill="var(--color-taxi)" style={{ visibility: "hidden" }} />

        {TURNS.map((turn, i) => (
          <g key={turn.ask} data-turn style={i ? { visibility: "hidden" } : undefined} fontFamily={SANS}>
            <g data-ask>
              <path d="M196 148 H560 V198 H196 Z" fill="var(--color-taxi)" />
              <text x="216" y="180" fontSize="21" fontWeight="600" fill="#0a0a09">
                {turn.ask.split(" ").map((word, w) => (
                  <tspan key={w} data-word>
                    {w ? ` ${word}` : word}
                  </tspan>
                ))}
              </text>
            </g>
            <g data-reply>
              <rect x="40" y="340" width="410" height="112" fill="var(--color-bone)" />
              <text x="60" y="368" fontSize="16" fontWeight="500" fill="#0a0a09" fillOpacity="0.75">
                {turn.reply}
              </text>
              {/* A pair of earbuds */}
              <g transform="translate(60 383)">
                <rect width="52" height="52" fill="#0a0a09" />
                <path d="M17 11 a7 7 0 0 1 7 7 v20 a3 3 0 0 1 -6 0 v-13 h-1 a7 7 0 0 1 0 -14 z" fill="var(--color-bone)" />
                <path d="M35 11 a7 7 0 0 0 -7 7 v20 a3 3 0 0 0 6 0 v-13 h1 a7 7 0 0 0 0 -14 z" fill="var(--color-taxi)" />
              </g>
              <text x="126" y="404" fontSize="17" fontWeight="700" fill="#0a0a09">
                Nord Buds 3 Pro
              </text>
              <text x="126" y="429" fontSize="19" fontWeight="800" fill="#0a0a09">
                ₹2,999
              </text>
              <g data-order>
                <rect x="318" y="390" width="112" height="38" fill="#0a0a09" />
                <text x="374" y="414.5" textAnchor="middle" fontSize="15" fontWeight="700" fill="var(--color-taxi)">
                  {turn.order}
                </text>
              </g>
            </g>
          </g>
        ))}
      </svg>
      <PosterHud
        tl={
          <>
            ShopAssist · Serverless
            <br />
            <span className="opacity-60">English + हिन्दी</span>
          </>
        }
        tr={
          <>
            Automated tests
            <br />
            <span className="text-base text-taxi">210</span>
          </>
        }
        bl="16 intents · 369 training phrases"
      />
    </div>
  );
}
