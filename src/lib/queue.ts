/* ============================================================
   queue.ts — queue joining, position mapping, advance tick
   ============================================================ */

import { LANE_HALF } from "./constants";
import { clamp, lerp, rnd, rr } from "./math";
import { logEvent } from "./world";
import type { Guest, World } from "./types";

export function joinQueue(W: World, g: Guest): void {
  const backId = W.queue.length ? W.queue[W.queue.length - 1] : null;
  const back   = backId != null ? W.byId.get(backId) ?? null : null;
  const gap    = back ? g.radius + back.radius + W.cfg.personalSpace : 0;
  g.s          = back ? Math.min(0, back.s - gap) : 0;
  g.lateral    = rr(W, -LANE_HALF + g.radius, LANE_HALF - g.radius);
  g.latTarget  = g.lateral;
  g.state      = "QUEUE";
  g.joinTime   = W.time;
  W.queue.push(g.id);
}

export function queuePos(W: World, g: Guest): { x: number; y: number } {
  if (g.s >= 0) {
    const p = W.queuePath.at(g.s);
    return { x: p.x - p.ty * g.lateral, y: p.y + p.tx * g.lateral };
  }
  // overflow fan spreading wider the further back
  const back   = -g.s;
  const spread = Math.min(90, LANE_HALF + back * 0.55);
  const lat    = clamp(g.lateral * (spread / LANE_HALF), -spread, spread);
  const origin = W.queuePts[0];
  return { x: origin.x + lat, y: origin.y + back * 0.75 + 14 };
}

export function advanceQueue(W: World, dt: number): void {
  for (let i = 0; i < W.queue.length; i++) {
    const g = W.byId.get(W.queue[i]);
    if (!g) continue;

    let targetS: number;
    if (i === 0) {
      targetS = W.queuePath.length;
    } else {
      const f       = W.byId.get(W.queue[i - 1])!;
      const same    = f.groupId === g.groupId;
      const latSep  = Math.abs(f.lateral - g.lateral);
      const shoulder = f.radius + g.radius + 2;
      const gap      = same
        ? (latSep > shoulder ? 1 : shoulder + 1)
        : f.radius + g.radius + W.cfg.personalSpace * (g.groupId % 3 === 0 ? 0.8 : 1);
      targetS = f.s - gap;
    }

    const step = g.baseSpeed * dt;
    if (targetS > g.s) g.s = Math.min(targetS, g.s + step);

    // lateral drift — people shuffle across the lane while waiting
    g.t += dt;
    if (g.t > 2.4) {
      g.t = 0;
      const room = LANE_HALF - g.radius;
      g.latTarget = clamp(g.lateral + rr(W, -9, 9), -room, room);
    }
    g.lateral = lerp(g.lateral, g.latTarget, clamp(dt * 0.7, 0, 1));

    const p = queuePos(W, g);
    g.pos.x = lerp(g.pos.x, p.x, clamp(dt * 5, 0, 1));
    g.pos.y = lerp(g.pos.y, p.y, clamp(dt * 5, 0, 1));

    g.patience -= dt * (g.kid ? 0.5 : 0.28);
    if (g.patience < 0 && i > 4 && rnd(W) < dt * 0.4) {
      W.queue.splice(i, 1);
      i--;
      g.state = "EXIT";
      g.note  = "gave up";
      g.satisfaction -= 15;
      g.path  = [{ x: 400, y: 618 }, { x: 380, y: 650 }];
      g.wpi   = 0;
      W.stats.bailed++;
      logEvent(W, "BAIL", `${g.name} left the line after ${Math.round(W.time - g.joinTime)}s`);
    }
  }
}
