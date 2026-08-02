/* ============================================================
   math.ts — pure math utilities + seeded RNG
   The RNG state lives on the World object so resets are clean.
   For module-level path construction a local seed is used.
   ============================================================ */

import type { World } from "./types";

export const clamp = (v: number, a: number, b: number) =>
  v < a ? a : v > b ? b : v;

export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

export const dist = (a: { x: number; y: number }, b: { x: number; y: number }) =>
  Math.hypot(a.x - b.x, a.y - b.y);

/* ---------- world-bound RNG (use during simulation) ---------- */
function lcg(seed: number): number {
  return ((seed * 1664525 + 1013904223) >>> 0);
}

/** Advance world RNG and return [0,1) */
export function rnd(W: World): number {
  W._seed = lcg(W._seed);
  return W._seed / 4294967296;
}

export function rr(W: World, a: number, b: number): number {
  return a + rnd(W) * (b - a);
}

export function pick<T>(W: World, arr: readonly T[]): T {
  return arr[Math.floor(rnd(W) * arr.length)];
}

/* ---------- module-level RNG for path construction ---------- */
// Paths are built once at module load; they don't need reproducibility
// so we just use Math.random for that context.
// (No simulation calls go through here.)

/* ---------- standalone (no-world) RNG for unit tests ---------- */
export function makePrng(seed = 1337) {
  let s = seed;
  return {
    rnd: () => { s = lcg(s); return s / 4294967296; },
    rr: (a: number, b: number) => { s = lcg(s); return a + (s / 4294967296) * (b - a); },
    pick: <T>(arr: readonly T[]) => { s = lcg(s); return arr[Math.floor((s / 4294967296) * arr.length)]; },
  };
}
