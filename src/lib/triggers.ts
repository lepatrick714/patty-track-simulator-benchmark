/* ============================================================
   triggers.ts — default trigger layout + types
   ============================================================ */

import type { Trigger } from "./types";

export function defaultTriggers(): Trigger[] {
  return [
    { id: 1, kind: "LIFT",    pos: 0.06, width: 0.10, gain: 1   },
    { id: 2, kind: "DROP",    pos: 0.19, width: 0.05, gain: 1.2 },
    { id: 3, kind: "CURVE",   pos: 0.29, width: 0.07, gain: 1   },
    { id: 4, kind: "AIRTIME", pos: 0.42, width: 0.06, gain: 1   },
    { id: 5, kind: "TUNNEL",  pos: 0.53, width: 0.05, gain: 1   },
    { id: 6, kind: "PHOTO",   pos: 0.62, width: 0.02, gain: 1   },
    { id: 7, kind: "SPLASH",  pos: 0.71, width: 0.05, gain: 1   },
    { id: 8, kind: "CURVE",   pos: 0.80, width: 0.06, gain: 0.8 },
    { id: 9, kind: "BRAKE",   pos: 0.92, width: 0.06, gain: 1   },
  ];
}
