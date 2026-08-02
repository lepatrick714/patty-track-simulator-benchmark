/* ============================================================
   grid.ts — spatial hash grid for neighbour queries
   ============================================================ */

import type { Guest, World } from "./types";

const CELL = 40;

export function buildGrid(W: World): void {
  W.grid.clear();
  for (const g of W.guests) {
    if (g.state === "RIDING") continue;
    const k = `${(g.pos.x / CELL) | 0},${(g.pos.y / CELL) | 0}`;
    let a = W.grid.get(k);
    if (!a) { a = []; W.grid.set(k, a); }
    a.push(g);
  }
}

export function neighbors(W: World, g: Guest): Guest[] {
  const cx = (g.pos.x / CELL) | 0;
  const cy = (g.pos.y / CELL) | 0;
  const out: Guest[] = [];
  for (let i = -1; i <= 1; i++) {
    for (let j = -1; j <= 1; j++) {
      const a = W.grid.get(`${cx + i},${cy + j}`);
      if (a) for (const o of a) if (o !== g) out.push(o);
    }
  }
  return out;
}
