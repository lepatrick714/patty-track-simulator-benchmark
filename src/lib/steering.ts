/* ============================================================
   steering.ts — movement, separation, obstacle avoidance
   ============================================================ */

import { KIOSKS, W_W, W_H } from "./constants";
import { clamp, lerp } from "./math";
import { neighbors } from "./grid";
import type { Guest, Vec2, World } from "./types";

export function steer(
  W: World,
  g: Guest,
  target: Vec2,
  dt: number,
  cap?: number
): number {
  const dx = target.x - g.pos.x;
  const dy = target.y - g.pos.y;
  const d  = Math.hypot(dx, dy) || 1;
  const speed = Math.min(g.baseSpeed, cap ?? g.baseSpeed);
  let ax = (dx / d) * speed;
  let ay = (dy / d) * speed;

  // separation — scaled by both body radii, tighter within a group
  let sx = 0, sy = 0;
  for (const o of neighbors(W, g)) {
    const ddx = g.pos.x - o.pos.x;
    const ddy = g.pos.y - o.pos.y;
    const dd  = Math.hypot(ddx, ddy) || 0.01;
    const same = o.groupId === g.groupId;
    const want = g.radius + o.radius + (same ? 1.5 : W.cfg.personalSpace);
    if (dd < want) {
      const push = (want - dd) / want;
      sx += (ddx / dd) * push * speed * 1.9;
      sy += (ddy / dd) * push * speed * 1.9;
    }
  }
  ax += sx;
  ay += sy;

  // kiosk avoidance
  for (const k of KIOSKS) {
    const ddx = g.pos.x - k.x;
    const ddy = g.pos.y - k.y;
    const dd  = Math.hypot(ddx, ddy) || 0.01;
    const want = k.r + g.radius + 6;
    if (dd < want) {
      ax += (ddx / dd) * (want - dd) * 8;
      ay += (ddy / dd) * (want - dd) * 8;
    }
  }

  // boundary wall avoidance — repel from painted cells proportional to
  // guest body radius (bigger/heavier guests need more clearance)
  {
    const md      = W.mapData;
    const span    = Math.ceil((g.radius + 10) / md.cellSize) + 1;
    const gcx     = (g.pos.x / md.cellSize) | 0;
    const gcy     = (g.pos.y / md.cellSize) | 0;
    for (let di = -span; di <= span; di++) {
      for (let dj = -span; dj <= span; dj++) {
        const ci = gcx + di, cj = gcy + dj;
        if (ci < 0 || ci >= md.cols || cj < 0 || cj >= md.rows) continue;
        if (!md.boundary[cj * md.cols + ci]) continue;
        // push away from cell centre
        const wx  = (ci + 0.5) * md.cellSize;
        const wy  = (cj + 0.5) * md.cellSize;
        const ddx = g.pos.x - wx, ddy = g.pos.y - wy;
        const dd  = Math.hypot(ddx, ddy) || 0.01;
        // clearance = body radius + half a cell + small buffer
        const want = g.radius + md.cellSize * 0.6 + 3;
        if (dd < want) {
          const push = ((want - dd) / want);
          ax += (ddx / dd) * push * speed * 4;
          ay += (ddy / dd) * push * speed * 4;
        }
      }
    }
  }

  const mag  = Math.hypot(ax, ay) || 1;
  const maxS = speed * 1.35;
  if (mag > maxS) { ax = (ax / mag) * maxS; ay = (ay / mag) * maxS; }

  g.vel.x = lerp(g.vel.x, ax, clamp(dt * 6, 0, 1));
  g.vel.y = lerp(g.vel.y, ay, clamp(dt * 6, 0, 1));
  g.pos.x = clamp(g.pos.x + g.vel.x * dt, 10, W_W - 10);
  g.pos.y = clamp(g.pos.y + g.vel.y * dt, 10, W_H - 10);

  return d;
}

export function followPath(W: World, g: Guest, dt: number, cap?: number): boolean {
  if (!g.path || g.wpi >= g.path.length) return true;
  const d = steer(W, g, g.path[g.wpi], dt, cap);
  if (d < 12) g.wpi++;
  return g.wpi >= g.path.length;
}
