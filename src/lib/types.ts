/* ============================================================
   types.ts — shared TypeScript interfaces for the world model
   ============================================================ */

import type { GroupType, PersonKind, TriggerKindKey } from "./constants";
import type { MapData } from "./mapData";

export type Vec2 = { x: number; y: number };
export type PathPoint = Vec2 & { tx?: number; ty?: number };

/* ---------- track / queue path ---------- */
export interface BuiltPath {
  pts: Vec2[];
  cum: number[];
  length: number;
  at(s: number): Vec2 & { tx: number; ty: number };
  closed: boolean;
}

/* ---------- trigger ---------- */
export interface Trigger {
  id: number;
  kind: TriggerKindKey;
  pos: number;   // 0–1 along track
  width: number; // fraction of track length
  gain: number;
}

/* ---------- guest ---------- */
export type GuestState =
  | "WANDER" | "TO_QUEUE" | "QUEUE"
  | "TO_GATE" | "RIDING" | "EXIT" | "LEAVE";

export interface Guest {
  id: number;
  name: string;
  groupId: number;
  kind: PersonKind;
  kid: boolean;
  height: number;
  build: number;
  girth: number;
  radius: number;
  baseSpeed: number;
  pos: Vec2;
  vel: Vec2;
  state: GuestState;
  t: number;
  target: Vec2 | null;
  path: Vec2[] | null;
  wpi: number;
  // queue
  s: number;
  lateral: number;
  latTarget: number;
  joinTime: number;
  // ride
  seat: number;
  seatSpan: number;
  thrill: number;
  nausea: number;
  tolerance: number;
  rides: number;
  patience: number;
  satisfaction: number;
  banned: boolean;
  note: string;
  dead?: boolean;
  ctd?: boolean; // counted too-short already
}

/* ---------- group ---------- */
export type GroupState = "PLAZA" | "TO_QUEUE";

export interface Group {
  id: number;
  type: GroupType;
  hue: number;
  members: number[]; // guest ids
  state: GroupState;
  timer: number;
  cohesion: number;
  leader: number | null; // guest id
}

/* ---------- ride ---------- */
export type RideState = "LOADING" | "RUNNING" | "UNLOAD";

export interface Ride {
  state: RideState;
  s: number;
  speed: number;
  riders: number[];     // guest ids currently aboard
  assigned: (number | null)[]; // seat-index → guest id
  dwell: number;
  dispatches: number;
  cycleTime: number;
  lastCycle: number;
  seatsUsed: number;
}

/* ---------- config ---------- */
export interface Cfg {
  spawnRate: number;
  maxGuests: number;
  minHeight: number;
  maxHeight: number;
  maxGirth: number;
  dwellMax: number;
  personalSpace: number;
  simSpeed: number;
  showSpace: boolean;
  showQueue: boolean;
  showIds: boolean;
  mix: Record<GroupType, number>;
}

/* ---------- stats ---------- */
export interface Stats {
  served: number;
  tooShort: number;
  refused: number;
  bailed: number;
  waitSum: number;
  waitN: number;
  lastWait: number;
  throughput: number;
  inPark: number;
  queueLen: number;
  queasy: number;
}

/* ---------- event log ---------- */
export interface LogEvent {
  id: number;
  t: number;
  kind: string;
  text: string;
}

/* ---------- world ---------- */
export interface World {
  // counters (moved from module-level globals)
  _gid: number;
  _grpid: number;
  _evid: number;
  _seed: number;
  spawnAcc: number;

  time: number;
  guests: Guest[];
  groups: Group[];
  byId: Map<number, Guest>;
  byGroup: Map<number, Group>;
  queue: number[]; // guest ids in order
  grid: Map<string, Guest[]>;
  triggers: Trigger[];
  events: LogEvent[];
  fired: Set<number>;
  ride: Ride;
  cfg: Cfg;
  stats: Stats;
  selected: number | null;

  /** Live boundary bitmap + editable queue waypoints (written by MapEditor) */
  mapData: MapData;
  /** Editable queue waypoints — editor drags these, world rebuilds queuePath */
  queuePts: Vec2[];
  /** Arc-length path rebuilt from queuePts whenever waypoints change */
  queuePath: BuiltPath;
}
