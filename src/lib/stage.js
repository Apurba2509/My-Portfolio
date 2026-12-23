// Where the hero's 3D world announces itself, so the loader can hand its digits over to it.
let settle;
let promise = new Promise((resolve) => (settle = resolve));

// Called by the hero with the world, or with null when this device can't run it.
export const setWorld = (world) => settle(world);
export function resetWorld() {
  settle(null);
  promise = new Promise((resolve) => (settle = resolve));
}

// The world if it turns up in time, otherwise null.
export const waitForWorld = (ms) => Promise.race([promise, new Promise((resolve) => setTimeout(() => resolve(null), ms))]);
