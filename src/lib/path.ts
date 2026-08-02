/* ============================================================
   path.ts — arc-length parameterised path builder
   QUEUE and TRACK are singletons built at module load.
   ============================================================ */

import { QUEUE_PTS, TRACK_PTS } from "./constants";
import { clamp, lerp, dist } from "./math";
import type { BuiltPath, Vec2 } from "./types";

export function makePath(
  points: readonly { x: number; y: number }[],
  closed: boolean,
  smooth: boolean
): BuiltPath {
  let pts: Vec2[] = points.map((p) => ({ ...p }));

  if (smooth) {
    pts = [];
    const n = points.length;
    const seg = 14;
    const lim = closed ? n : n - 1;
    for (let i = 0; i < lim; i++) {
      const p0 = points[(i - 1 + n) % n];
      const p1 = points[i];
      const p2 = points[(i + 1) % n];
      const p3 = points[(i + 2) % n];
      for (let j = 0; j < seg; j++) {
        const t = j / seg, t2 = t * t, t3 = t2 * t;
        pts.push({
          x:
            0.5 *
            ((2 * p1.x) +
              (-p0.x + p2.x) * t +
              (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 +
              (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3),
          y:
            0.5 *
            ((2 * p1.y) +
              (-p0.y + p2.y) * t +
              (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * t2 +
              (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * t3),
        });
      }
    }
    if (closed) pts.push({ ...pts[0] });
  }

  const cum: number[] = [0];
  for (let i = 1; i < pts.length; i++) {
    cum.push(cum[i - 1] + dist(pts[i - 1], pts[i]));
  }
  const length = cum[cum.length - 1];

  const at = (s: number) => {
    const d = closed
      ? ((s % length) + length) % length
      : clamp(s, 0, length);
    let lo = 0, hi = cum.length - 1;
    while (lo < hi - 1) {
      const mid = (lo + hi) >> 1;
      if (cum[mid] <= d) lo = mid; else hi = mid;
    }
    const segLen = cum[hi] - cum[lo] || 1;
    const t = (d - cum[lo]) / segLen;
    const a = pts[lo], b = pts[hi];
    const tx = (b.x - a.x) / segLen;
    const ty = (b.y - a.y) / segLen;
    return { x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t), tx, ty };
  };

  return { pts, cum, length, at, closed };
}

/** Switchback queue path (straight segments, no smoothing) */
export const QUEUE = makePath(QUEUE_PTS, false, false);

/** Closed coaster track (Catmull-Rom smoothed) */
export const TRACK = makePath(TRACK_PTS, true, true);
