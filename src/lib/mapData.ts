/* ============================================================
   mapData.ts — boundary bitmap + editable path waypoints
   ============================================================ */

import { W_W, W_H } from "./constants";

/** Grid cell size in canvas pixels. 8px → 150×102 cells for 1200×820 canvas. */
export const MAP_CELL = 8;

export interface MapData {
  /** Flat array: boundary[row * cols + col] = 1 means solid wall */
  boundary: Uint8Array;
  cellSize: number;
  cols: number;
  rows: number;
}

export function createMapData(cellSize = MAP_CELL): MapData {
  const cols = Math.ceil(W_W / cellSize);
  const rows = Math.ceil(W_H / cellSize);
  return {
    boundary: new Uint8Array(cols * rows),
    cellSize,
    cols,
    rows,
  };
}

/** Is the world-space point inside a boundary cell? */
export function isBoundaryAt(m: MapData, wx: number, wy: number): boolean {
  const c = (wx / m.cellSize) | 0;
  const r = (wy / m.cellSize) | 0;
  if (c < 0 || c >= m.cols || r < 0 || r >= m.rows) return false;
  return m.boundary[r * m.cols + c] !== 0;
}

/** Write a single cell. */
export function setBoundaryAt(m: MapData, wx: number, wy: number, val: boolean): void {
  const c = (wx / m.cellSize) | 0;
  const r = (wy / m.cellSize) | 0;
  if (c < 0 || c >= m.cols || r < 0 || r >= m.rows) return;
  m.boundary[r * m.cols + c] = val ? 1 : 0;
}

/**
 * Paint a circular brush of world-radius `brushR` centred on (wx, wy).
 * val=true → wall, val=false → erase.
 */
export function paintCircle(m: MapData, wx: number, wy: number, brushR: number, val: boolean): void {
  const { cellSize, cols, rows } = m;
  const span = Math.ceil(brushR / cellSize) + 1;
  const cx   = (wx / cellSize) | 0;
  const cy   = (wy / cellSize) | 0;
  for (let di = -span; di <= span; di++) {
    for (let dj = -span; dj <= span; dj++) {
      const ci = cx + di, cj = cy + dj;
      if (ci < 0 || ci >= cols || cj < 0 || cj >= rows) continue;
      // distance from brush centre to cell centre
      const ddx = (ci + 0.5) * cellSize - wx;
      const ddy = (cj + 0.5) * cellSize - wy;
      if (Math.hypot(ddx, ddy) <= brushR) {
        m.boundary[cj * cols + ci] = val ? 1 : 0;
      }
    }
  }
}

/** Serialise to a compact base64 string (for save/load). */
export function serialise(m: MapData): string {
  const bin = Array.from(m.boundary).map((b) => (b ? "1" : "0")).join("");
  // pack 8 bits per char
  let out = "";
  for (let i = 0; i < bin.length; i += 6) {
    out += String.fromCharCode(64 + parseInt(bin.slice(i, i + 6).padEnd(6, "0"), 2));
  }
  return `${m.cellSize}:${m.cols}:${m.rows}:${btoa(out)}`;
}

/** Deserialise from a compact base64 string. */
export function deserialise(s: string): MapData | null {
  try {
    const [cs, co, ro, data] = s.split(":");
    const cellSize = parseInt(cs), cols = parseInt(co), rows = parseInt(ro);
    const raw = atob(data);
    let bin = "";
    for (let i = 0; i < raw.length; i++) {
      bin += (raw.charCodeAt(i) - 64).toString(2).padStart(6, "0");
    }
    const boundary = new Uint8Array(cols * rows);
    for (let i = 0; i < boundary.length; i++) boundary[i] = bin[i] === "1" ? 1 : 0;
    return { boundary, cellSize, cols, rows };
  } catch {
    return null;
  }
}
