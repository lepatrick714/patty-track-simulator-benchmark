/* ============================================================
   ride.ts — loading, running, unloading state machine
   ============================================================ */

import {
  APPROACH_Y, EXIT_PATH, EXIT_Y,
  GATE_DX, GATE_X0, GATE_Y,
  SEATS, TRIGGER_KINDS,
} from "./constants";
import { clamp, lerp } from "./math";
import { TRACK } from "./path";
import { logEvent } from "./world";
import type { Guest, Trigger, World } from "./types";

/* ---------- helpers ---------- */
export function seatsNeeded(W: World, g: Guest): number {
  return g.girth > W.cfg.maxGirth * 0.95 ? 2 : 1;
}

export function fits(W: World, g: Guest): boolean {
  return g.girth <= W.cfg.maxGirth;
}

export function gatePos(i: number): { x: number; y: number } {
  return { x: GATE_X0 + i * GATE_DX, y: GATE_Y };
}

export function activeTrigger(W: World, frac: number): Trigger | null {
  for (const t of W.triggers) {
    const a = t.pos, b = t.pos + t.width;
    if (frac >= a && frac <= b) return t;
    if (b > 1 && frac + 1 >= a && frac + 1 <= b) return t;
  }
  return null;
}

export function seatWorld(
  s: number,
  seat: number,
  span: number
): { x: number; y: number; tx: number; ty: number } {
  const p    = TRACK.at(s);
  const row  = Math.floor(seat / 2);
  const col  = seat % 2;
  const back = -(row - 1.5) * 11;
  const side = (col - 0.5) * (span > 1 ? 0 : 9);
  return {
    x: p.x + p.tx * back - p.ty * side,
    y: p.y + p.ty * back + p.tx * side,
    tx: p.tx,
    ty: p.ty,
  };
}

/* ---------- LOADING phase ---------- */
function loadRiders(W: World, dt: number): void {
  const R = W.ride;
  R.dwell += dt;
  let guard = 0;

  while (W.queue.length && guard++ < 3) {
    const g = W.byId.get(W.queue[0]);
    if (!g) { W.queue.shift(); continue; }
    if (g.s < W.queuePath.length - 6) break; // not at airgates yet

    const need = seatsNeeded(W, g);

    if (!fits(W, g)) {
      W.queue.shift();
      g.state        = "EXIT";
      g.banned       = true;
      g.note         = "restraint won't lock";
      g.satisfaction -= 25;
      g.path         = [
        { x: 700, y: APPROACH_Y + 22 },
        { x: 700, y: 210 },
        { x: 380, y: 215 },
        { x: 372, y: 640 },
      ];
      g.wpi = 0;
      W.stats.refused++;
      logEvent(W, "REFUSE", `${g.name} refused at the gate — ${g.girth}cm over seat limit`);
      continue;
    }

    const free: number[] = [];
    for (let i = 0; i < SEATS; i++) if (!R.assigned[i]) free.push(i);
    if (free.length < need) break;

    let chosen: number[] | null = null;
    if (need === 2) {
      for (let i = 0; i < SEATS - 1; i++) {
        if (!R.assigned[i] && !R.assigned[i + 1] && i % 2 === 0) {
          chosen = [i, i + 1];
          break;
        }
      }
      if (!chosen) break;
    } else {
      chosen = [free[0]];
    }

    W.queue.shift();
    for (const s of chosen) R.assigned[s] = g.id;
    g.seat     = chosen[0];
    g.seatSpan = chosen.length;
    g.state    = "TO_GATE";

    const gp = gatePos(chosen[0] + (chosen.length - 1) * 0.5);
    g.path = [
      { x: 700, y: APPROACH_Y },
      { x: gp.x, y: APPROACH_Y },
      { x: gp.x, y: GATE_Y + 8 },
    ];
    g.wpi = 0;

    const wait = W.time - g.joinTime;
    W.stats.waitSum  += wait;
    W.stats.waitN++;
    W.stats.lastWait  = wait;
  }
}

/* ---------- main ride updater ---------- */
export function updateRide(W: World, dt: number): void {
  const R = W.ride;

  /* === LOADING === */
  if (R.state === "LOADING") {
    loadRiders(W, dt);
    const assignedCount = R.assigned.filter(Boolean).length;
    const seated        = R.riders.length;
    const uniqueSeated  = new Set(R.assigned.filter(Boolean)).size;
    const allSeated     = assignedCount > 0 && seated >= uniqueSeated;

    // straggler timeout
    if (R.dwell > W.cfg.dwellMax * 2 && seated > 0 && !allSeated) {
      for (let i = 0; i < SEATS; i++) {
        const id = R.assigned[i];
        if (id && !R.riders.includes(id)) {
          const g = W.byId.get(id);
          R.assigned[i] = null;
          if (g) {
            g.state = "EXIT";
            g.note  = "missed the dispatch";
            g.path  = [{ x: 700, y: 210 }, { x: 380, y: 215 }, { x: 372, y: 640 }];
            g.wpi   = 0;
          }
        }
      }
      logEvent(W, "HOLD", "Gates closed on stragglers");
    }

    const dispatch =
      (allSeated && assignedCount >= SEATS - 1) ||
      (R.dwell > W.cfg.dwellMax && seated > 0 && allSeated);

    if (dispatch) {
      R.state       = "RUNNING";
      R.s           = 0;
      R.speed       = 18;
      R.dispatches++;
      R.cycleTime   = 0;
      R.seatsUsed   = assignedCount;
      W.fired.clear();
      logEvent(W, "DISPATCH", `Train ${R.dispatches} dispatched — ${seated} riders, ${assignedCount}/${SEATS} seats`);
      for (const id of R.riders) {
        const g = W.byId.get(id);
        if (g) g.note = "on ride";
      }
    }
    return;
  }

  /* === RUNNING === */
  if (R.state === "RUNNING") {
    R.cycleTime += dt;
    const frac = R.s / TRACK.length;
    const trig = activeTrigger(W, frac);
    const kind = trig ? TRIGGER_KINDS[trig.kind] : null;
    const targetSpeed = kind ? kind.speed : 90;
    R.speed = lerp(
      R.speed,
      targetSpeed,
      clamp(dt * (kind && kind.speed > R.speed ? 2.6 : 1.5), 0, 1)
    );
    R.s += R.speed * dt;

    if (trig && !W.fired.has(trig.id)) {
      W.fired.add(trig.id);
      logEvent(W, "TRIGGER", `${kind!.label} @ ${(trig.pos * 100).toFixed(0)}% — ${R.riders.length} riders`);
    }

    if (kind && trig) {
      for (const id of R.riders) {
        const g = W.byId.get(id);
        if (!g) continue;
        const tallBonus = 1 + (g.height - 160) / 320;
        const heavyDrag = 1 + (g.build - 1) * 0.45;
        g.thrill += kind.thrill * trig.gain * tallBonus * dt;
        g.nausea  = Math.max(0, g.nausea + kind.nausea * trig.gain * heavyDrag * dt);
      }
    }

    for (const id of R.riders) {
      const g = W.byId.get(id);
      if (!g) continue;
      const sw = seatWorld(R.s, g.seat, g.seatSpan ?? 1);
      g.pos.x = sw.x;
      g.pos.y = sw.y;
    }

    if (R.s >= TRACK.length) {
      R.s         = 0;
      R.speed     = 0;
      R.state     = "UNLOAD";
      R.dwell     = 0;
      R.lastCycle = R.cycleTime;
      logEvent(W, "ARRIVE", `Train ${R.dispatches} back in ${R.cycleTime.toFixed(1)}s`);
    }
    return;
  }

  /* === UNLOAD === */
  if (R.state === "UNLOAD") {
    R.dwell += dt;
    if (R.dwell > 2) {
      for (const id of R.riders) {
        const g = W.byId.get(id);
        if (!g) continue;
        g.rides++;
        g.state  = "EXIT";
        g.seat   = -1;
        const queasy = g.nausea > g.tolerance;
        g.satisfaction = clamp(
          g.satisfaction + (queasy ? -18 : 22) + Math.min(20, g.thrill / 8),
          0, 100
        );
        g.note = queasy ? "queasy" : "loved it";
        if (queasy) {
          g.banned = true;
          W.stats.queasy++;
          logEvent(W, "MEDIC", `${g.name} is green — nausea ${Math.round(g.nausea)}/${Math.round(g.tolerance)}`);
        }
        g.path = [{ x: g.pos.x, y: EXIT_Y }, ...EXIT_PATH];
        g.wpi  = 0;
        W.stats.served++;
      }
      R.riders   = [];
      R.assigned = new Array(SEATS).fill(null);
      R.state    = "LOADING";
      R.dwell    = 0;
    }
  }
}
