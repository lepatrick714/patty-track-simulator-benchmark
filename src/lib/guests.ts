/* ============================================================
   guests.ts — entity factories for guests and groups
   ============================================================ */

import {
  COHESION, ENTRY, FIRST_NAMES, GROUP_TYPES, PERSON, PLAZA,
  type GroupType, type PersonKind,
} from "./constants";
import { rnd, rr, pick } from "./math";
import type { Guest, Group, World } from "./types";

/* ---------- composition rules ---------- */
export function composition(W: World, type: GroupType): PersonKind[] {
  if (type === "SOLO")    return ["adult"];
  if (type === "COUPLE")  return ["adult", "adult"];
  if (type === "FRIENDS") return Array<PersonKind>(Math.floor(rr(W, 3, 6))).fill("adult");
  if (type === "SENIORS") return Array<PersonKind>(Math.floor(rr(W, 2, 5))).fill("senior");
  if (type === "SCHOOL")  return (Array<PersonKind>(Math.floor(rr(W, 5, 9))).fill("teen")).concat(["adult"]);
  // FAMILY
  const numAdults = rnd(W) < 0.3 ? 1 : 2;
  const numKids   = Math.floor(rr(W, 1, 4));
  return ([...Array<PersonKind>(numAdults).fill("adult"), ...Array<PersonKind>(numKids).fill("kid")]);
}

/* ---------- weighted group type picker ---------- */
export function rollType(W: World): GroupType {
  const mix = W.cfg.mix;
  let total = 0;
  for (const t of GROUP_TYPES) total += mix[t] || 0;
  if (total <= 0) return "SOLO";
  let r = rnd(W) * total;
  for (const t of GROUP_TYPES) {
    r -= mix[t] || 0;
    if (r <= 0) return t;
  }
  return "SOLO";
}

/* ---------- guest factory ---------- */
export function makeGuest(W: World, group: Group, kind: PersonKind): Guest {
  const P = PERSON[kind] ?? PERSON.adult;
  const isKid = kind === "kid";
  const height = rr(W, P.h[0], P.h[1]);

  const build =
    kind === "adult"
      ? 0.70 + ((rnd(W) + rnd(W) + rnd(W)) / 3) * 0.95
      : rr(W, P.b[0], P.b[1]);

  const radius   = 3.6 + build * 3.6 + (height - 100) * 0.012;
  const speed    = P.spd + (height - 160) * 0.14 - (build - 1) * 13 + rr(W, -3, 3);
  const id       = W._gid++;

  return {
    id,
    name: pick(W, FIRST_NAMES) + "-" + String(id).padStart(3, "0"),
    groupId: group.id,
    kind,
    kid: isKid,
    height: Math.round(height),
    build: +build.toFixed(2),
    girth: Math.round(60 + build * 42),
    radius,
    baseSpeed: Math.max(18, speed),
    pos: { x: ENTRY.x + rr(W, -14, 14), y: ENTRY.y + rr(W, -10, 10) },
    vel: { x: 0, y: 0 },
    state: "WANDER",
    t: 0,
    target: null,
    path: null,
    wpi: 0,
    s: 0,
    lateral: 0,
    latTarget: 0,
    joinTime: 0,
    seat: -1,
    seatSpan: 1,
    thrill: 0,
    nausea: 0,
    tolerance: rr(W, P.tol[0], P.tol[1]),
    rides: 0,
    satisfaction: 60,
    patience: rr(W, P.pat[0], P.pat[1]),
    banned: false,
    note: "",
  };
}

/* ---------- group factory ---------- */
export function spawnGroup(
  W: World,
  forceType?: GroupType,
  at?: { x: number; y: number }
): Group {
  const type = forceType ?? rollType(W);
  const group: Group = {
    id: W._grpid++,
    type,
    hue: Math.floor(rnd(W) * 360),
    members: [],
    state: "PLAZA",
    timer: rr(W, 3, 12),
    cohesion: COHESION[type],
    leader: null,
  };

  const comp = composition(W, type);
  for (const kind of comp) {
    const m = makeGuest(W, group, kind);
    if (at) {
      m.pos = { x: at.x + rr(W, -16, 16), y: at.y + rr(W, -12, 12) };
    }
    group.members.push(m.id);
    W.guests.push(m);
    W.byId.set(m.id, m);
  }

  group.leader = group.members[0];
  W.groups.push(group);
  W.byGroup.set(group.id, group);
  return group;
}

/* ---------- helpers ---------- */
export function groupMembers(W: World, grp: Group): Guest[] {
  return grp.members.map((id) => W.byId.get(id)!).filter(Boolean);
}

export function eligible(W: World, m: Guest): boolean {
  return m.height >= W.cfg.minHeight && m.height <= W.cfg.maxHeight;
}
