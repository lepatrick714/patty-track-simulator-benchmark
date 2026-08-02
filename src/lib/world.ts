/* ============================================================
   world.ts — World factory, path rebuild, and event logger
   ============================================================ */

import { SEATS, PLAZA, QUEUE_PTS } from "./constants";
import { defaultTriggers } from "./triggers";
import { spawnGroup } from "./guests";
import { rr } from "./math";
import { makePath, QUEUE } from "./path";
import { createMapData } from "./mapData";
import type { World } from "./types";

export function createWorld(): World {
  const W: World = {
    // counters — no more module-level globals
    _gid: 1,
    _grpid: 1,
    _evid: 1,
    _seed: 1337,
    spawnAcc: 0,

    time: 0,
    guests: [],
    groups: [],
    byId: new Map(),
    byGroup: new Map(),
    queue: [],
    grid: new Map(),
    triggers: defaultTriggers(),
    events: [],
    fired: new Set(),

    ride: {
      state: "LOADING",
      s: 0,
      speed: 0,
      riders: [],
      assigned: new Array(SEATS).fill(null),
      dwell: 0,
      dispatches: 0,
      cycleTime: 0,
      lastCycle: 0,
      seatsUsed: 0,
    },

    cfg: {
      spawnRate: 0.12,
      maxGuests: 190,
      minHeight: 122,
      maxHeight: 198,
      maxGirth: 126,
      dwellMax: 22,
      personalSpace: 7,
      simSpeed: 1,
      showSpace: false,
      showQueue: true,
      showIds: false,
      mix: { FAMILY: 30, COUPLE: 20, FRIENDS: 18, SOLO: 18, SCHOOL: 8, SENIORS: 6 },
    },

    stats: {
      served: 0,
      tooShort: 0,
      refused: 0,
      bailed: 0,
      waitSum: 0,
      waitN: 0,
      lastWait: 0,
      throughput: 0,
      inPark: 0,
      queueLen: 0,
      queasy: 0,
    },

    selected: null,

    mapData:   createMapData(),
    queuePts:  QUEUE_PTS.map((p) => ({ ...p })),
    queuePath: QUEUE,
  };

  // seed park with 12 groups scattered across the plaza
  for (let i = 0; i < 12; i++) {
    const g = spawnGroup(W);
    for (const id of g.members) {
      const m = W.byId.get(id)!;
      m.pos = {
        x: rr(W, PLAZA.x + 40, PLAZA.x + PLAZA.w - 40),
        y: rr(W, PLAZA.y + 20, PLAZA.y + PLAZA.h - 20),
      };
    }
  }

  return W;
}

export function logEvent(W: World, kind: string, text: string): void {
  W.events.unshift({ id: W._evid++, t: W.time, kind, text });
  if (W.events.length > 60) W.events.length = 60;
}

/** Rebuild the arc-length queue path from editable waypoints.
 *  Call this after any MapEditor waypoint drag. */
export function rebuildQueuePath(W: World): void {
  W.queuePath = makePath(W.queuePts, false, false);
}
