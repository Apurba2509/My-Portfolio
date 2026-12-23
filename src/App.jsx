import { lazy, Suspense, useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { ScrollTrigger, reducedMotion } from "./lib/gsap";
import { getLenis, keepPlace, startSmoothScroll } from "./lib/smooth";
import { ReadyContext } from "./lib/ready";
import { registerAgentTools } from "./lib/agent-tools";
import { startTrip } from "./lib/trip";
import Preloader from "./components/Preloader";
import { GridOverlay, ScrollProgress } from "./components/Chrome";
import Nav from "./components/Nav";
import Hero from "./components/Hero";
import About from "./components/About";
import Tapes from "./components/Tapes";
import Work from "./components/Work";
import City from "./components/City";
import Journey from "./components/Journey";
import Stack from "./components/Stack";
import Faq from "./components/Faq";
import Contact from "./components/Contact";

// Downloaded the first time someone opens it.
const Terminal = lazy(() => import("./components/Terminal"));

// The loader plays once per browser session, and never for people who prefer reduced motion.
const SEEN_KEY = "apurba:intro-seen";
function skipIntro() {
  try {
    return reducedMotion() || sessionStorage.getItem(SEEN_KEY) === "1";
  } catch {
    return false;
  }
}
const noSubscribe = () => () => {};

const SECTIONS = ["top", "about", "work", "city", "journey", "stack", "faq", "contact"];

export default function App() {
  // The pre-rendered HTML always includes the loader; the browser drops it before the first
  // paint when it isn't needed, so the server and client markup match during hydration.
  const skip = useSyncExternalStore(noSubscribe, skipIntro, () => false);
  const [revealed, setRevealed] = useState(false);
  const ready = skip || revealed;

  useEffect(() => {
    const stopScroll = startSmoothScroll();
    const stopKeeping = keepPlace(SECTIONS);
    document.fonts?.ready.then(() => ScrollTrigger.refresh());
    return () => {
      stopKeeping();
      stopScroll();
    };
  }, []);

  // The terminal opens with "/", like search boxes do, or with Ctrl/Cmd + K.
  const [terminal, setTerminal] = useState({ used: false, open: false });
  const openTerminal = useCallback(() => setTerminal({ used: true, open: true }), []);
  const closeTerminal = useCallback(() => setTerminal((t) => ({ ...t, open: false })), []);
  useEffect(() => {
    if (!ready) return;
    const key = (e) => {
      const typing = e.target.closest?.("input, textarea, select, [contenteditable]");
      const slash = e.key === "/" && !typing && !e.metaKey && !e.ctrlKey && !e.altKey;
      const palette = e.key.toLowerCase() === "k" && (e.metaKey || e.ctrlKey);
      if (!slash && !palette) return;
      e.preventDefault();
      openTerminal();
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [ready, openTerminal]);

  // Let AI agents in the browser ask for facts about Apurba directly (WebMCP).
  useEffect(() => registerAgentTools(), []);
  useEffect(startTrip, []);

  useEffect(() => {
    document.documentElement.classList.toggle("is-loading", !ready);
    if (ready) {
      getLenis()?.start();
      try {
        sessionStorage.setItem(SEEN_KEY, "1");
      } catch {
        // Private mode: the loader simply plays again next time.
      }
    } else {
      getLenis()?.stop();
    }
  }, [ready]);

  return (
    <ReadyContext.Provider value={ready}>
      <a href="#content" className="skip-link">
        Skip to content
      </a>
      {!ready && <Preloader onReveal={() => setRevealed(true)} />}
      <Nav onTerminal={openTerminal} />
      <main id="content">
        <Hero />
        <div id="beyond">
          <About />
        </div>
        <Tapes />
        <Work />
        <City />
        <Journey />
        <Stack />
        <Faq />
      </main>
      <Contact />
      <ScrollProgress />
      <GridOverlay />
      {terminal.used && (
        <Suspense fallback={null}>
          <Terminal open={terminal.open} onClose={closeTerminal} />
        </Suspense>
      )}
    </ReadyContext.Provider>
  );
}
