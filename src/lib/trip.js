// Measures the visit for the receipt in the contact section: how far you scrolled and how long you
// stayed. It lives in this tab's memory only and is gone when you leave.
const PIXELS_PER_METRE = 3779.5; // CSS defines an inch as 96 pixels.
let started = 0;
let last = 0;
let pixels = 0;

export function startTrip() {
  if (started) return;
  started = performance.now();
  last = window.scrollY;
  window.addEventListener(
    "scroll",
    () => {
      pixels += Math.abs(window.scrollY - last);
      last = window.scrollY;
    },
    { passive: true }
  );
}

export function readTrip() {
  const seconds = Math.floor((performance.now() - started) / 1000);
  return {
    distance: `${(pixels / PIXELS_PER_METRE).toFixed(2)} m`,
    time: `${String(Math.floor(seconds / 60)).padStart(2, "0")}:${String(seconds % 60).padStart(2, "0")}`,
  };
}
