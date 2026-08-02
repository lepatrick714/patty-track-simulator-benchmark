/* ============================================================
   constants.ts — palette, geometry, layout, ride config
   ============================================================ */

/* ---------- palette ---------- */
export const C = {
  ground: "#0D1520",
  deck: "#131E2B",
  panel: "#16212F",
  panel2: "#1B2939",
  line: "#28394D",
  line2: "#334A63",
  ink: "#C9D8E6",
  dim: "#7C93AB",
  faint: "#4E657E",
  amber: "#FFB020",
  teal: "#4ED6C0",
  alert: "#FF5C6C",
  paved: "#1A2634",
  paved2: "#203040",
} as const;

/* ---------- canvas dimensions ---------- */
export const W_W = 1200;
export const W_H = 820;

/* ---------- geometry ---------- */
export const PLAZA = { x: 70, y: 600, w: 1080, h: 190 };
export const ENTRY = { x: 120, y: 775 };

export const QUEUE_PTS = [
  { x: 430, y: 585 }, { x: 640, y: 585 },
  { x: 640, y: 525 }, { x: 430, y: 525 },
  { x: 430, y: 465 }, { x: 640, y: 465 },
  { x: 640, y: 405 }, { x: 430, y: 405 },
  { x: 430, y: 345 }, { x: 640, y: 345 },
  { x: 640, y: 285 }, { x: 430, y: 285 },
  { x: 430, y: 225 }, { x: 610, y: 200 }, { x: 668, y: 168 },
] as const;

export const LANE_HALF = 24;

export const TRACK_PTS = [
  { x: 760, y: 100 }, { x: 880, y: 97 }, { x: 1000, y: 100 },
  { x: 1090, y: 140 }, { x: 1142, y: 250 }, { x: 1126, y: 392 },
  { x: 1040, y: 496 }, { x: 900, y: 532 }, { x: 790, y: 480 },
  { x: 730, y: 372 }, { x: 704, y: 246 }, { x: 714, y: 150 },
] as const;

export const PLATFORM = { x: 762, y: 112, w: 250, h: 46 };
export const GATE_Y = 122;
export const APPROACH_Y = 168;
export const EXIT_Y = 52;
export const EXIT_RUN_X = 1120;
export const EXIT_PATH = [
  { x: EXIT_RUN_X, y: EXIT_Y },
  { x: EXIT_RUN_X, y: 590 },
  { x: 1080, y: 660 },
];

export const SEATS = 8; // 4 rows × 2
export const GATE_X0 = 786;
export const GATE_DX = 30;

export const KIOSKS = [
  { x: 240, y: 700, r: 20, label: "SNACKS" },
  { x: 640, y: 700, r: 24, label: "LOCKERS" },
  { x: 985, y: 712, r: 20, label: "SHOP" },
] as const;

/* ---------- trigger definitions ---------- */
export type TriggerKindKey =
  | "LIFT" | "DROP" | "CURVE" | "AIRTIME"
  | "SPLASH" | "TUNNEL" | "PHOTO" | "BRAKE";

export type TriggerKindDef = {
  label: string;
  speed: number;
  thrill: number;
  nausea: number;
  color: string;
};

export const TRIGGER_KINDS: Record<TriggerKindKey, TriggerKindDef> = {
  LIFT:    { label: "Lift hill",      speed: 22,  thrill: 2,  nausea: 0,  color: "#8FA6BF" },
  DROP:    { label: "Drop",           speed: 165, thrill: 20, nausea: 9,  color: "#FF5C6C" },
  CURVE:   { label: "Banked turn",    speed: 95,  thrill: 9,  nausea: 16, color: "#FFB020" },
  AIRTIME: { label: "Airtime hill",   speed: 120, thrill: 14, nausea: 7,  color: "#C77DFF" },
  SPLASH:  { label: "Splashdown",     speed: 75,  thrill: 11, nausea: 5,  color: "#4ED6C0" },
  TUNNEL:  { label: "Tunnel",         speed: 105, thrill: 7,  nausea: 5,  color: "#5B7FA6" },
  PHOTO:   { label: "On-ride photo",  speed: 110, thrill: 3,  nausea: 0,  color: "#F5F0E6" },
  BRAKE:   { label: "Brake run",      speed: 30,  thrill: 0,  nausea: -6, color: "#6E8AA6" },
};

/* ---------- group / guest config ---------- */
export const GROUP_TYPES = [
  "FAMILY", "COUPLE", "FRIENDS", "SOLO", "SCHOOL", "SENIORS",
] as const;
export type GroupType = (typeof GROUP_TYPES)[number];

export const TYPE_META: Record<GroupType, { label: string; note: string }> = {
  FAMILY:  { label: "Families",      note: "1–2 adults, 1–3 kids · slowest-member pace" },
  COUPLE:  { label: "Couples",       note: "2 adults · stay shoulder to shoulder" },
  FRIENDS: { label: "Friend groups", note: "3–5 adults · loose cluster, high tolerance" },
  SOLO:    { label: "Solo riders",   note: "1 adult · fast, fills gaps in line" },
  SCHOOL:  { label: "School party",  note: "5–8 teens + chaperone · restless, low patience" },
  SENIORS: { label: "Seniors",       note: "2–4 adults · slow walk, low nausea tolerance" },
};

export const COHESION: Record<GroupType, number> = {
  FAMILY: 1.0, COUPLE: 0.85, FRIENDS: 0.45,
  SOLO: 0, SCHOOL: 0.7, SENIORS: 0.9,
};

export const FIRST_NAMES = [
  "Ana","Bo","Cy","Dee","Eli","Fen","Gus","Hal","Ira","Jo",
  "Kai","Lu","Mo","Nia","Oz","Pia","Quin","Rae","Sol","Tam",
  "Uli","Vic","Wren","Xan","Yuri","Zed",
];

export type PersonKind = "kid" | "teen" | "adult" | "senior";

export const PERSON: Record<PersonKind, {
  h: [number, number];
  b: [number, number];
  spd: number;
  pat: [number, number];
  tol: [number, number];
}> = {
  kid:    { h: [96, 142],  b: [0.72, 1.05], spd: 30, pat: [40, 80],  tol: [45, 100] },
  teen:   { h: [148, 182], b: [0.70, 1.25], spd: 44, pat: [30, 65],  tol: [55, 110] },
  adult:  { h: [150, 198], b: [0.70, 1.65], spd: 40, pat: [55, 100], tol: [32, 100] },
  senior: { h: [148, 184], b: [0.72, 1.45], spd: 27, pat: [60, 100], tol: [20, 62]  },
};

/* ---------- styling helpers (non-Tailwind inline use) ---------- */
export const mono: React.CSSProperties = {
  fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace",
};
export const head: React.CSSProperties = {
  fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace",
  letterSpacing: "0.16em",
  textTransform: "uppercase",
};

// React CSSProperties import needed — add a lightweight type alias
import type React from "react";
