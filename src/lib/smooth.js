import Lenis from "lenis";
import { gsap, ScrollTrigger, reducedMotion } from "./gsap";

let lenis = null;

// Lenis drives the page scroll; GSAP's ticker drives Lenis so ScrollTrigger stays in sync.
export function startSmoothScroll() {
  if (reducedMotion()) return () => {};

  lenis = new Lenis({ lerp: 0.09, wheelMultiplier: 1 });
  lenis.on("scroll", ScrollTrigger.update);
  const tick = (time) => lenis?.raf(time * 1000);
  gsap.ticker.add(tick);
  gsap.ticker.lagSmoothing(0);

  return () => {
    gsap.ticker.remove(tick);
    lenis?.destroy();
    lenis = null;
  };
}

export const getLenis = () => lenis;

export function scrollToTarget(target, options = {}) {
  if (lenis) {
    lenis.scrollTo(target, { duration: 1.6, ...options });
    return;
  }
  if (typeof target === "number") {
    window.scrollTo({ top: target, behavior: reducedMotion() ? "auto" : "smooth" });
    return;
  }
  const el = typeof target === "string" ? document.querySelector(target) : target;
  el?.scrollIntoView({ behavior: reducedMotion() ? "auto" : "smooth" });
}

// Turning a phone or resizing the window changes the height of every section, so the same pixel is
// suddenly somewhere else on the page. This remembers the section you're in and how far through it
// you are, and takes you back there once the new layout has been measured.
export function keepPlace(ids) {
  let tops = [];
  let size = null;
  let place = { index: 0, part: 0 };

  const measure = () => {
    const y = window.scrollY;
    tops = ids.map((id) => {
      const el = document.getElementById(id);
      return (el.closest(".pin-spacer") ?? el).getBoundingClientRect().top + y;
    });
    tops.push(document.documentElement.scrollHeight - window.innerHeight);
    size = [window.innerWidth, window.innerHeight];
  };
  const span = (i) => Math.max(1, tops[i + 1] - tops[i]);

  // On phones the address bar sliding away also changes the height, but not the layout.
  const resized = () => {
    const height = Math.abs(window.innerHeight - size[1]);
    return window.innerWidth !== size[0] || height > (ScrollTrigger.isTouch === 1 ? window.innerHeight / 4 : 0);
  };

  // Some sections only pin above a certain width, so growing the window adds a pin in the middle of the
  // page. Each pin pushes down everything after it, so they have to be measured from the top down.
  const sort = () => {
    const sections = ids.map((id) => document.getElementById(id));
    const follows = (section, el) => section === el || section.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING;
    const rank = new Map(
      ScrollTrigger.getAll().map((t) => [t, t.trigger ? sections.filter((s) => follows(s, t.trigger)).length : Infinity]),
    );
    ScrollTrigger.sort((a, b) => (rank.get(a) === rank.get(b) ? 0 : rank.get(a) - rank.get(b)));
  };

  const remember = () => {
    if (!size || resized()) return; // Already the new layout: the old place is the right one.
    const y = window.scrollY;
    let index = ids.length - 1;
    while (index > 0 && tops[index] > y) index--;
    place = { index, part: (y - tops[index]) / span(index) };
  };

  const restore = () => {
    const moved = size && resized();
    measure();
    if (!moved) return remember();
    const y = tops[place.index] + place.part * span(place.index);
    if (lenis) {
      lenis.resize();
      lenis.scrollTo(y, { immediate: true, force: true });
    } else {
      window.scrollTo({ top: y, behavior: "instant" });
    }
    ScrollTrigger.update();
  };

  window.addEventListener("scroll", remember, { passive: true });
  ScrollTrigger.addEventListener("refreshInit", sort);
  ScrollTrigger.addEventListener("refresh", restore);
  return () => {
    window.removeEventListener("scroll", remember);
    ScrollTrigger.removeEventListener("refreshInit", sort);
    ScrollTrigger.removeEventListener("refresh", restore);
  };
}

// Anchor clicks go through Lenis so they glide instead of jumping.
export function handleAnchor(event) {
  const href = event.currentTarget.getAttribute("href");
  if (!href?.startsWith("#")) return;
  event.preventDefault();
  scrollToTarget(href === "#" ? 0 : href);
  if (href !== "#") history.replaceState(null, "", href);
}
