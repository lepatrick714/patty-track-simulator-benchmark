/* ============================================================
   sim.ts — per-tick simulation step: groups, guests, spawning
   ============================================================ */

import { PLAZA, ENTRY } from "./constants";
import { clamp, rnd, rr } from "./math";
import { eligible, groupMembers, spawnGroup } from "./guests";
import { buildGrid } from "./grid";
import { steer, followPath } from "./steering";
import { joinQueue, advanceQueue } from "./queue";
import { updateRide } from "./ride";
import { logEvent } from "./world";
import { dist } from "./math";
import type { Group, Guest, World } from "./types";

/* ---------- group decision ---------- */
export function decideGroup(W: World, grp: Group, dt: number): void {
  if (grp.state !== "PLAZA") return;
  grp.timer -= dt;
  if (grp.timer > 0) return;

  const mem = groupMembers(W, grp);
  if (!mem.length) return;
  if (mem.every((m) => m.state !== "WANDER")) { grp.timer = 4; return; }

  const avgPat = mem.reduce((a, m) => a + m.patience, 0) / mem.length;
  const qLen   = W.queue.length;
  if (qLen > 8 + avgPat * 0.5) { grp.timer = rr(W, 6, 14); return; }

  const ok = mem.filter((m) => eligible(W, m) && !m.banned);
  const no = mem.filter((m) => !eligible(W, m) || m.banned);

  if (!ok.length) {
    grp.timer = rr(W, 20, 45);
    const short = mem.filter((m) => !eligible(W, m));
    for (const m of short) {
      m.satisfaction -= 6;
      m.note = "under height";
      if (!m.ctd) { m.ctd = true; W.stats.tooShort++; }
    }
    for (const m of mem) if (eligible(W, m) && !m.note) m.note = "sitting this one out";
    logEvent(
      W,
      short.length ? "HEIGHT" : "SKIP",
      short.length
        ? `Group ${grp.id} (${grp.type}) turned away at the height stick`
        : `Group ${grp.id} (${grp.type}) has had enough of this ride`
    );
    return;
  }

  let riders = ok;
  if (no.length && grp.type === "FAMILY" && ok.length > 1) {
    const guardian = ok[ok.length - 1];
    riders = ok.slice(0, -1);
    guardian.note  = "waiting with kids";
    guardian.satisfaction -= 2;
    logEvent(W, "SWAP", `Group ${grp.id} split — ${no.length} too short, ${guardian.name} waits`);
  } else if (no.length) {
    for (const m of no) {
      if (eligible(W, m)) continue;
      m.note = "under height";
      if (!m.ctd) { m.ctd = true; W.stats.tooShort++; }
    }
  }

  for (const m of riders) {
    m.state = "TO_QUEUE";
    m.path  = [{ x: rr(W, 370, 400), y: rr(W, 630, 660) }, { x: 430, y: 600 }];
    m.wpi   = 0;
    m.note  = "";
  }
  grp.state = "TO_QUEUE";
}

/* ---------- individual guest FSM ---------- */
export function updateGuest(W: World, g: Guest, dt: number): void {
  const grp = W.byGroup.get(g.groupId);

  switch (g.state) {
    case "WANDER": {
      g.t -= dt;
      if (!g.target || g.t <= 0) {
        const lead   = grp && grp.cohesion > 0.5 ? W.byId.get(grp.leader!) : null;
        const anchor = lead && lead !== g ? lead.pos : null;
        g.target = anchor
          ? {
              x: clamp(anchor.x + rr(W, -45, 45), PLAZA.x + 20, PLAZA.x + PLAZA.w - 20),
              y: clamp(anchor.y + rr(W, -35, 35), PLAZA.y + 15, PLAZA.y + PLAZA.h - 15),
            }
          : {
              x: rr(W, PLAZA.x + 25, PLAZA.x + PLAZA.w - 25),
              y: rr(W, PLAZA.y + 18, PLAZA.y + PLAZA.h - 18),
            };
        g.t = rr(W, 3, 9);
      }
      steer(W, g, g.target!, dt, g.baseSpeed * 0.6);
      g.patience = Math.min(100, g.patience + dt * 1.2);
      break;
    }

    case "TO_QUEUE": {
      let cap = g.baseSpeed;
      if (grp && grp.cohesion > 0.4) {
        const mem = groupMembers(W, grp).filter((m) => m.state === "TO_QUEUE");
        if (mem.length) cap = Math.min(...mem.map((m) => m.baseSpeed));
        const lead = W.byId.get(grp.leader!);
        if (lead && lead !== g && dist(lead.pos, g.pos) > 70) cap = g.baseSpeed * 1.15;
      }
      if (followPath(W, g, dt, cap)) joinQueue(W, g);
      break;
    }

    case "TO_GATE": {
      if (followPath(W, g, dt, g.baseSpeed)) {
        const R = W.ride;
        if (R.state === "LOADING") {
          g.state  = "RIDING";
          R.riders.push(g.id);
          g.thrill = 0;
          g.nausea = Math.max(0, g.nausea - 20);
          g.note   = "boarded";
        }
      }
      break;
    }

    case "RIDING": break;

    case "EXIT": {
      if (followPath(W, g, dt, g.baseSpeed * 1.05)) {
        if (grp) grp.state = "PLAZA";
        const done = g.satisfaction < 35 || g.rides >= 3 || g.patience < 12;
        if (done) {
          g.state = "LEAVE";
          g.path  = [{ x: 200, y: 740 }, { x: ENTRY.x - 60, y: ENTRY.y }];
          g.wpi   = 0;
        } else {
          g.state = "WANDER";
          g.t     = rr(W, 4, 12);
          if (grp) grp.timer = rr(W, 8, 20);
        }
      }
      break;
    }

    case "LEAVE": {
      if (followPath(W, g, dt, g.baseSpeed)) g.dead = true;
      break;
    }

    default: break;
  }
}

/* ---------- main simulation tick ---------- */
export function step(W: World, dt: number): void {
  W.time     += dt;
  W.spawnAcc += dt * W.cfg.spawnRate;

  while (W.spawnAcc > 1) {
    W.spawnAcc -= 1;
    if (W.guests.length < W.cfg.maxGuests) spawnGroup(W);
  }

  for (const grp of W.groups) decideGroup(W, grp, dt);
  advanceQueue(W, dt);
  updateRide(W, dt);
  buildGrid(W);
  for (const g of W.guests) updateGuest(W, g, dt);

  // prune dead guests
  if (W.guests.some((g) => g.dead)) {
    W.guests = W.guests.filter((g) => {
      if (!g.dead) return true;
      W.byId.delete(g.id);
      if (W.selected === g.id) W.selected = null;
      return false;
    });
    for (const grp of W.groups) {
      grp.members = grp.members.filter((id) => W.byId.has(id));
    }
    W.groups = W.groups.filter((grp) => {
      if (grp.members.length) return true;
      W.byGroup.delete(grp.id);
      return false;
    });
  }

  W.stats.inPark    = W.guests.length;
  W.stats.queueLen  = W.queue.length;
  W.stats.throughput = W.time > 5 ? (W.stats.served / W.time) * 3600 : 0;
}
