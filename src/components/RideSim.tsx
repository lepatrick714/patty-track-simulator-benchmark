"use client";

import React, { useRef, useEffect, useState, useCallback } from "react";
import {
  C, W_W, W_H, SEATS,
  GROUP_TYPES, TYPE_META, TRIGGER_KINDS,
  head, mono,
} from "@/lib/constants";
import { clamp } from "@/lib/math";
import { defaultTriggers } from "@/lib/triggers";
import { spawnGroup } from "@/lib/guests";
import { createWorld, logEvent } from "@/lib/world";
import { step } from "@/lib/sim";
import { draw } from "@/lib/render";
import { Panel, Stat, Slider, Toggle, Bar } from "@/components/ui";
import MapEditor from "@/components/MapEditor";
import { TRACK } from "@/lib/path";
import type { Cfg, Trigger, World } from "@/lib/types";
import type { GroupType } from "@/lib/constants";

/* ---------- snapshot (serialisable, sent to React state) ---------- */
interface Snap {
  time: number;
  stats: World["stats"];
  ride: {
    state: string; speed: number; frac: number;
    riders: number; dispatches: number;
    lastCycle: number; dwell: number;
    seats: (0 | 1)[];
  };
  events: World["events"];
  guests: {
    id: number; name: string; groupId: number; state: string;
    kid: boolean; kind: string; height: number; girth: number;
    build: number; thrill: number; nausea: number; tolerance: number;
    patience: number; rides: number; note: string; sat: number;
    hue: number; type: string;
  }[];
  selected: number | null;
}

/* ============================================================ */
export default function RideSim() {
  const canvasRef  = useRef<HTMLCanvasElement>(null);
  const worldRef   = useRef<World | null>(null);
  const rafRef     = useRef(0);
  const lastRef    = useRef(0);

  const [running, setRunning]   = useState(true);
  const [editorMode, setEditorMode] = useState(false);
  const [snap,    setSnap]      = useState<Snap | null>(null);

  const [cfg, setCfg] = useState<Cfg>({
    spawnRate: 0.12, maxGuests: 190, minHeight: 122, maxHeight: 198,
    maxGirth: 126, dwellMax: 22, personalSpace: 7, simSpeed: 1,
    showSpace: false, showQueue: true, showIds: false,
    mix: { FAMILY: 30, COUPLE: 20, FRIENDS: 18, SOLO: 18, SCHOOL: 8, SENIORS: 6 },
  });

  const [tab,      setTab]      = useState<"ALL" | "QUEUE" | "RIDE" | "PARK">("ALL");
  const [mix,      setMix]      = useState<Record<GroupType, number>>(
    { FAMILY: 30, COUPLE: 20, FRIENDS: 18, SOLO: 18, SCHOOL: 8, SENIORS: 6 }
  );
  const [dropType, setDropType] = useState<GroupType>("FAMILY");
  const [dropMode, setDropMode] = useState(false);
  const [triggers, setTriggers] = useState<Trigger[]>(defaultTriggers);
  const [selTrig,  setSelTrig]  = useState<number | null>(null);

  const tapeRef     = useRef<HTMLDivElement>(null);
  const dropModeRef = useRef(false);
  const dropTypeRef = useRef<GroupType>("FAMILY");
  const dragRef     = useRef<number | null>(null);

  // lazy-initialise world
  if (!worldRef.current) worldRef.current = createWorld();

  useEffect(() => { if (worldRef.current) Object.assign(worldRef.current.cfg, cfg); }, [cfg]);
  useEffect(() => { if (worldRef.current) worldRef.current.cfg.mix = mix; }, [mix]);
  useEffect(() => { dropModeRef.current = dropMode; dropTypeRef.current = dropType; }, [dropMode, dropType]);
  useEffect(() => {
    if (worldRef.current)
      worldRef.current.triggers = triggers.slice().sort((a, b) => a.pos - b.pos);
  }, [triggers]);

  /* ---------- animation loop ---------- */
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d")!;
    let acc = 0;

    const loop = (ts: number) => {
      rafRef.current = requestAnimationFrame(loop);
      const W = worldRef.current!;
      const raw = lastRef.current ? Math.min(0.05, (ts - lastRef.current) / 1000) : 0.016;
      lastRef.current = ts;

      if (running) {
        const dt  = raw * cfg.simSpeed;
        const sub = Math.max(1, Math.ceil(dt / 0.034));
        for (let i = 0; i < sub; i++) step(W, dt / sub);
      }
      draw(ctx, W);

      acc += raw;
      if (acc > 0.12) {
        acc = 0;
        const R = W.ride;
        setSnap({
          time:  W.time,
          stats: { ...W.stats },
          ride: {
            state: R.state, speed: R.speed,
            frac: R.s / TRACK.length,
            riders: R.riders.length, dispatches: R.dispatches,
            lastCycle: R.lastCycle, dwell: R.dwell,
            seats: R.assigned.map((a) => (a ? 1 : 0)) as (0 | 1)[],
          },
          events: W.events.slice(0, 14),
          guests: W.guests.map((g) => ({
            id: g.id, name: g.name, groupId: g.groupId, state: g.state,
            kid: g.kid, kind: g.kind, height: g.height, girth: g.girth,
            build: g.build, thrill: g.thrill, nausea: g.nausea,
            tolerance: g.tolerance, patience: g.patience, rides: g.rides,
            note: g.note, sat: g.satisfaction,
            hue:  (W.byGroup.get(g.groupId) ?? { hue: 200 }).hue,
            type: (W.byGroup.get(g.groupId) ?? { type: "?" }).type as string,
          })),
          selected: W.selected,
        });
      }
    };

    rafRef.current = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(rafRef.current);
  }, [running, cfg.simSpeed]);

  /* ---------- canvas click ---------- */
  const onCanvasClick = useCallback((e: React.MouseEvent<HTMLCanvasElement>) => {
    const W    = worldRef.current!;
    const rect = e.currentTarget.getBoundingClientRect();
    const x    = ((e.clientX - rect.left) / rect.width)  * W_W;
    const y    = ((e.clientY - rect.top)  / rect.height) * W_H;

    if (dropModeRef.current) {
      const grp = spawnGroup(W, dropTypeRef.current, { x, y });
      logEvent(W, "SPAWN", `${TYPE_META[grp.type].label.replace(/s$/, "")} of ${grp.members.length} arrived`);
      W.selected = grp.members[0] ?? null;
      return;
    }

    let best: number | null = null, bd = 22;
    for (const g of W.guests) {
      const d = Math.hypot(g.pos.x - x, g.pos.y - y);
      if (d < bd) { bd = d; best = g.id; }
    }
    W.selected = best;
    setSnap((s) => (s ? { ...s, selected: best } : s));
  }, []);

  /* ---------- trigger tape ---------- */
  const tapeXToPos = (clientX: number) => {
    const r = tapeRef.current!.getBoundingClientRect();
    return clamp((clientX - r.left) / r.width, 0, 0.995);
  };
  const onTapeDown = (e: React.PointerEvent, id: number) => {
    e.preventDefault();
    dragRef.current = id;
    setSelTrig(id);
    (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
  };
  const onTapeMove = (e: React.PointerEvent) => {
    if (dragRef.current == null) return;
    const pos = tapeXToPos(e.clientX);
    setTriggers((ts) =>
      ts.map((t) => t.id === dragRef.current
        ? { ...t, pos: +Math.min(pos, 0.98 - t.width).toFixed(3) }
        : t)
    );
  };
  const onTapeUp = () => { dragRef.current = null; };

  const addTrigger = () => {
    const id = Math.max(0, ...triggers.map((t) => t.id)) + 1;
    const t: Trigger = { id, kind: "CURVE", pos: 0.5, width: 0.05, gain: 1 };
    setTriggers((ts) => [...ts, t]);
    setSelTrig(id);
  };
  const updTrigger = (id: number, patch: Partial<Trigger>) =>
    setTriggers((ts) => ts.map((t) => (t.id === id ? { ...t, ...patch } : t)));
  const delTrigger = (id: number) => { setTriggers((ts) => ts.filter((t) => t.id !== id)); setSelTrig(null); };

  /* ---------- derived ---------- */
  const s       = snap;
  const sel     = s?.selected ? s.guests.find((g) => g.id === s.selected) ?? null : null;
  const avgWait = s && s.stats.waitN ? s.stats.waitSum / s.stats.waitN : 0;
  const trigSel = triggers.find((t) => t.id === selTrig);

  const filtered = s
    ? s.guests.filter((g) =>
        tab === "ALL"   ? true :
        tab === "RIDE"  ? g.state === "RIDING" || g.state === "TO_GATE" :
        tab === "QUEUE" ? g.state === "QUEUE" :
        ["WANDER", "EXIT", "LEAVE", "TO_QUEUE"].includes(g.state)
      ).slice(0, 60)
    : [];

  const resetWorld = () => {
    worldRef.current = createWorld();
    const W = worldRef.current;
    Object.assign(W.cfg, cfg);
    W.cfg.mix      = mix;
    W.triggers     = triggers;
  };

  /* ---------- render ---------- */
  return (
    <>
      {/* fullscreen map editor overlay */}
      {editorMode && (
        <div className="fixed inset-0 z-50">
          <MapEditor
            worldRef={worldRef}
            onClose={() => { setEditorMode(false); setRunning(true); }}
          />
        </div>
      )}

    <div className="min-h-screen w-full p-3 md:p-5" style={{ background: C.ground, color: C.ink }}>
      <div className="mx-auto flex max-w-[1500px] flex-col gap-3">

        {/* header */}
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <div style={{ ...head, fontSize: 10, color: C.amber }}>Ride operations · live sim</div>
            <h1 style={{ ...mono, fontSize: 24, letterSpacing: "-0.02em" }}>
              Circuit 01 <span style={{ color: C.faint }}>/ top-down</span>
            </h1>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={() => setRunning((r) => !r)}
              className="rounded px-4 py-2"
              style={{ ...head, fontSize: 10, background: running ? C.amber : "transparent", color: running ? "#0D1520" : C.amber, border: `1px solid ${C.amber}` }}
            >
              {running ? "Pause" : "Run"}
            </button>
            {[0.5, 1, 2, 4].map((v) => (
              <button key={v} onClick={() => setCfg((c) => ({ ...c, simSpeed: v }))} className="rounded px-3 py-2"
                style={{ ...mono, fontSize: 10, background: cfg.simSpeed === v ? C.panel2 : "transparent", color: cfg.simSpeed === v ? C.teal : C.faint, border: `1px solid ${cfg.simSpeed === v ? C.teal : C.line}` }}>
                {v}×
              </button>
            ))}
            <button onClick={resetWorld} className="rounded px-3 py-2"
              style={{ ...head, fontSize: 10, color: C.faint, border: `1px solid ${C.line}` }}>
              Reset park
            </button>
            <button
              onClick={() => { setRunning(false); setEditorMode(true); }}
              className="rounded px-3 py-2"
              style={{ ...head, fontSize: 10, color: C.teal, border: `1px solid ${C.teal}` }}>
              Map editor
            </button>
          </div>
        </div>

        <div className="flex flex-col gap-3 xl:flex-row">
          {/* left: canvas + tape */}
          <div className="flex flex-1 flex-col gap-3">
            <div className="rounded" style={{ border: `1px solid ${C.line}`, background: C.deck, overflow: "hidden" }}>
              <canvas
                ref={canvasRef} width={W_W} height={W_H}
                onClick={onCanvasClick}
                style={{ width: "100%", height: "auto", display: "block", cursor: dropMode ? "copy" : "crosshair" }}
              />
            </div>

            {/* circuit tape */}
            <Panel
              title="Circuit tape · drag a flag to move it" pad={false}
              right={<button onClick={addTrigger} style={{ ...head, fontSize: 9, color: C.teal }}>+ Add trigger</button>}
            >
              <div className="px-3 pb-3 pt-4">
                <div
                  ref={tapeRef}
                  onPointerMove={onTapeMove} onPointerUp={onTapeUp} onPointerLeave={onTapeUp}
                  className="relative select-none"
                  style={{ height: 62, background: C.panel2, border: `1px solid ${C.line}`, borderRadius: 3, touchAction: "none" }}
                >
                  {triggers.map((t) => {
                    const k = TRIGGER_KINDS[t.kind];
                    return (
                      <div key={t.id} onPointerDown={(e) => onTapeDown(e, t.id)}
                        className="absolute top-0 flex h-full cursor-ew-resize items-start justify-center"
                        style={{ left: `${t.pos * 100}%`, width: `${t.width * 100}%`, background: k.color + (selTrig === t.id ? "3D" : "1F"), borderLeft: `2px solid ${k.color}`, minWidth: 6 }}>
                        <span style={{ ...mono, fontSize: 8, color: k.color, marginTop: 3, whiteSpace: "nowrap" }}>{t.kind}</span>
                      </div>
                    );
                  })}
                  {s && (
                    <div className="absolute" style={{ left: `${s.ride.frac * 100}%`, top: 0, bottom: 0, width: 2, background: s.ride.state === "RUNNING" ? C.amber : C.faint, transition: "left 90ms linear" }}>
                      <div style={{ position: "absolute", top: -7, left: -4, width: 10, height: 6, background: s.ride.state === "RUNNING" ? C.amber : C.faint, clipPath: "polygon(0 0,100% 0,50% 100%)" }} />
                    </div>
                  )}
                  <div className="absolute bottom-0 left-0 right-0 flex justify-between px-1" style={{ ...mono, fontSize: 8, color: C.faint }}>
                    {[0, 25, 50, 75, 100].map((n) => <span key={n}>{n}%</span>)}
                  </div>
                </div>

                {trigSel ? (
                  <div className="mt-3 flex flex-wrap items-end gap-4">
                    <label className="flex flex-col gap-1">
                      <span style={{ ...head, fontSize: 8, color: C.faint }}>Effect</span>
                      <select value={trigSel.kind} onChange={(e) => updTrigger(trigSel.id, { kind: e.target.value as Trigger["kind"] })}
                        style={{ ...mono, fontSize: 11, background: C.panel2, color: C.ink, border: `1px solid ${C.line2}`, padding: "5px 8px", borderRadius: 3 }}>
                        {Object.keys(TRIGGER_KINDS).map((k) => (
                          <option key={k} value={k}>{TRIGGER_KINDS[k as keyof typeof TRIGGER_KINDS].label}</option>
                        ))}
                      </select>
                    </label>
                    <div className="w-32">
                      <Slider label="Length" value={+(trigSel.width * 100).toFixed(0)} min={1} max={20} step={1} unit="%"
                        onChange={(v) => updTrigger(trigSel.id, { width: v / 100 })} />
                    </div>
                    <div className="w-32">
                      <Slider label="Intensity" value={trigSel.gain} min={0.2} max={2} step={0.1} unit="×"
                        onChange={(v) => updTrigger(trigSel.id, { gain: v })} />
                    </div>
                    <div style={{ ...mono, fontSize: 9.5, color: C.dim }}>
                      target {TRIGGER_KINDS[trigSel.kind].speed} u/s · thrill +{TRIGGER_KINDS[trigSel.kind].thrill}/s · nausea {TRIGGER_KINDS[trigSel.kind].nausea >= 0 ? "+" : ""}{TRIGGER_KINDS[trigSel.kind].nausea}/s
                    </div>
                    <button onClick={() => delTrigger(trigSel.id)} style={{ ...head, fontSize: 9, color: C.alert }}>Remove</button>
                  </div>
                ) : (
                  <p className="mt-3" style={{ ...mono, fontSize: 10, color: C.faint }}>
                    Pick a flag to change what it does to the train and the people in it.
                  </p>
                )}
              </div>
            </Panel>

            <Panel title="Legend">
              <div className="grid grid-cols-2 gap-x-6 gap-y-1.5 md:grid-cols-4" style={{ ...mono, fontSize: 9.5, color: C.dim }}>
                <span>Circle size = body width</span>
                <span>Ring brightness = height</span>
                <span>Fill hue = group</span>
                <span>Green dot = queasy</span>
                <span>Red cross = turned away</span>
                <span>Amber gate = seat assigned</span>
                <span>Click anyone to track them</span>
                <span>Dashed line = queue path</span>
                <span>Grey fill = senior</span>
              </div>
            </Panel>
          </div>

          {/* right: telemetry */}
          <div className="flex w-full flex-col gap-3 xl:w-[400px]">

            <Panel title="Ride status"
              right={<span style={{ ...mono, fontSize: 9.5, color: s?.ride.state === "RUNNING" ? C.amber : C.teal }}>{s ? s.ride.state : "—"}</span>}>
              <div className="grid grid-cols-3 gap-3">
                <Stat label="Speed"      value={s ? s.ride.speed.toFixed(0) : "0"} unit="u/s" accent={C.amber} />
                <Stat label="On board"   value={s ? s.ride.riders : 0} unit={`/${SEATS}`} />
                <Stat label="Dispatches" value={s ? s.ride.dispatches : 0} />
                <Stat label="Cycle"      value={s ? s.ride.lastCycle.toFixed(1) : "0.0"} unit="s" />
                <Stat label="Throughput" value={s ? Math.round(s.stats.throughput) : 0} unit="pph" accent={C.teal} />
                <Stat label="Served"     value={s ? s.stats.served : 0} />
              </div>
              <div className="mt-3 flex gap-1">
                {(s ? s.ride.seats : new Array(SEATS).fill(0)).map((v, i) => (
                  <div key={i} className="h-2 flex-1 rounded-sm" style={{ background: v ? C.amber : C.line }} />
                ))}
              </div>
            </Panel>

            <Panel title="Crowd">
              <div className="grid grid-cols-3 gap-3">
                <Stat label="In park"  value={s ? s.stats.inPark : 0} />
                <Stat label="In line"  value={s ? s.stats.queueLen : 0} />
                <Stat label="Avg wait" value={avgWait.toFixed(0)} unit="s" />
                <Stat label="Too short" value={s ? s.stats.tooShort : 0} accent={C.alert} />
                <Stat label="Left line" value={s ? s.stats.bailed : 0} />
                <Stat label="Refused"   value={s ? s.stats.refused : 0} accent={C.alert} />
                <Stat label="Queasy"    value={s ? s.stats.queasy : 0} />
              </div>
            </Panel>

            {sel && (
              <Panel title={`Tracking · ${sel.name}`}
                right={<button onClick={() => { worldRef.current!.selected = null; setSnap((x) => x ? { ...x, selected: null } : x); }}
                  style={{ ...head, fontSize: 9, color: C.faint }}>Clear</button>}>
                <div className="mb-2 flex items-center gap-2">
                  <span className="inline-block rounded-full" style={{ width: 10, height: 10, background: `hsl(${sel.hue},45%,58%)` }} />
                  <span style={{ ...mono, fontSize: 10, color: C.dim }}>
                    group {sel.groupId} · {TYPE_META[sel.type as GroupType]?.label ?? sel.type} · {sel.kind}
                  </span>
                </div>
                <div className="grid grid-cols-3 gap-3">
                  <Stat label="Height" value={sel.height} unit="cm" />
                  <Stat label="Waist"  value={sel.girth}  unit="cm" accent={sel.girth > cfg.maxGirth ? C.alert : undefined} />
                  <Stat label="Build"  value={sel.build}  unit="×" />
                </div>
                <div className="mt-3 flex flex-col gap-2">
                  <Bar label="Thrill"       v={sel.thrill}  max={150}          color={C.amber} />
                  <Bar label="Nausea"       v={sel.nausea}  max={sel.tolerance} color={sel.nausea > sel.tolerance ? C.alert : C.teal} />
                  <Bar label="Patience"     v={sel.patience} max={100}          color={C.dim} />
                  <Bar label="Satisfaction" v={sel.sat}      max={100}          color={C.teal} />
                </div>
                <div className="mt-3 flex justify-between" style={{ ...mono, fontSize: 10, color: C.dim }}>
                  <span>state <span style={{ color: C.ink }}>{sel.state}</span></span>
                  <span>rides <span style={{ color: C.ink }}>{sel.rides}</span></span>
                  {sel.note && <span style={{ color: C.amber }}>{sel.note}</span>}
                </div>
              </Panel>
            )}

            <Panel title="People" pad={false}
              right={
                <div className="flex gap-2">
                  {(["ALL", "QUEUE", "RIDE", "PARK"] as const).map((t) => (
                    <button key={t} onClick={() => setTab(t)} style={{ ...head, fontSize: 8.5, color: tab === t ? C.teal : C.faint }}>{t}</button>
                  ))}
                </div>
              }>
              <div className="overflow-y-auto" style={{ maxHeight: 250 }}>
                <table className="w-full" style={{ ...mono, fontSize: 9.5 }}>
                  <thead>
                    <tr style={{ color: C.faint, borderBottom: `1px solid ${C.line}` }}>
                      <th className="px-3 py-1.5 text-left font-normal">Name</th>
                      <th className="py-1.5 text-right font-normal">cm</th>
                      <th className="py-1.5 text-right font-normal">Thr</th>
                      <th className="py-1.5 text-right font-normal">Nau</th>
                      <th className="px-3 py-1.5 text-right font-normal">State</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filtered.map((g) => (
                      <tr key={g.id}
                        onClick={() => { worldRef.current!.selected = g.id; setSnap((x) => x ? { ...x, selected: g.id } : x); }}
                        className="cursor-pointer"
                        style={{ background: s?.selected === g.id ? C.panel2 : "transparent", color: C.dim }}>
                        <td className="px-3 py-1">
                          <span className="mr-1.5 inline-block rounded-full align-middle" style={{ width: 7, height: 7, background: `hsl(${g.hue},45%,58%)` }} />
                          <span style={{ color: C.ink }}>{g.name}</span>
                        </td>
                        <td className="py-1 text-right">{g.height}</td>
                        <td className="py-1 text-right" style={{ color: g.thrill > 55 ? C.amber : C.dim }}>{Math.round(g.thrill)}</td>
                        <td className="py-1 text-right" style={{ color: g.nausea > g.tolerance ? C.alert : C.dim }}>{Math.round(g.nausea)}</td>
                        <td className="px-3 py-1 text-right">{g.state}</td>
                      </tr>
                    ))}
                    {!filtered.length && (
                      <tr><td colSpan={5} className="px-3 py-4" style={{ color: C.faint }}>Nobody here yet.</td></tr>
                    )}
                  </tbody>
                </table>
              </div>
            </Panel>

            <Panel title="Event log" pad={false}>
              <div className="overflow-y-auto" style={{ maxHeight: 170 }}>
                {s?.events.map((e) => (
                  <div key={e.id} className="flex gap-2 px-3 py-1" style={{ ...mono, fontSize: 9.5, borderBottom: `1px solid ${C.deck}` }}>
                    <span style={{ color: C.faint, minWidth: 42 }}>{e.t.toFixed(0)}s</span>
                    <span style={{ color: e.kind === "REFUSE" || e.kind === "MEDIC" ? C.alert : e.kind === "DISPATCH" ? C.amber : C.teal, minWidth: 62 }}>{e.kind}</span>
                    <span style={{ color: C.dim }}>{e.text}</span>
                  </div>
                ))}
                {(!s || !s.events.length) && (
                  <div className="px-3 py-4" style={{ ...mono, fontSize: 10, color: C.faint }}>Nothing logged yet.</div>
                )}
              </div>
            </Panel>

            <Panel title="Who turns up"
              right={<button onClick={() => setMix({ FAMILY: 30, COUPLE: 20, FRIENDS: 18, SOLO: 18, SCHOOL: 8, SENIORS: 6 })}
                style={{ ...head, fontSize: 9, color: C.faint }}>Reset mix</button>}>
              <p className="mb-3" style={{ ...mono, fontSize: 9.5, color: C.faint }}>
                Share of arriving groups. Set one to zero to keep that type out of the park.
              </p>
              <div className="flex flex-col gap-2.5">
                {GROUP_TYPES.map((t) => {
                  const total = GROUP_TYPES.reduce((a, k) => a + (mix[k] || 0), 0) || 1;
                  const pct   = Math.round((mix[t] / total) * 100);
                  return (
                    <div key={t} className="flex flex-col gap-1">
                      <div className="flex items-baseline justify-between">
                        <span style={{ ...mono, fontSize: 10, color: mix[t] ? C.ink : C.faint }}>{TYPE_META[t].label}</span>
                        <span style={{ ...mono, fontSize: 9.5, color: mix[t] ? C.amber : C.faint }}>{pct}%</span>
                      </div>
                      <input type="range" min={0} max={50} step={1} value={mix[t]}
                        onChange={(e) => setMix((m) => ({ ...m, [t]: parseInt(e.target.value, 10) }))}
                        className="w-full" style={{ accentColor: mix[t] ? C.amber : C.line2, height: 13 }} />
                      <span style={{ ...mono, fontSize: 8.5, color: C.faint }}>{TYPE_META[t].note}</span>
                    </div>
                  );
                })}
              </div>
              <div className="mt-4 pt-3" style={{ borderTop: `1px solid ${C.line}` }}>
                <span style={{ ...head, fontSize: 8, color: C.faint }}>Drop a group by hand</span>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {GROUP_TYPES.map((t) => (
                    <button key={t} onClick={() => setDropType(t)} className="rounded px-2 py-1"
                      style={{ ...mono, fontSize: 9, color: dropType === t ? C.teal : C.dim, border: `1px solid ${dropType === t ? C.teal : C.line}`, background: dropType === t ? C.panel2 : "transparent" }}>
                      {TYPE_META[t].label}
                    </button>
                  ))}
                </div>
                <div className="mt-2 flex gap-2">
                  <button
                    onClick={() => {
                      const W   = worldRef.current!;
                      const grp = spawnGroup(W, dropType, { x: 200 + Math.random() * 800, y: 640 + Math.random() * 120 });
                      logEvent(W, "SPAWN", `${TYPE_META[grp.type].label.replace(/s$/, "")} of ${grp.members.length} arrived`);
                    }}
                    className="flex-1 rounded px-3 py-2"
                    style={{ ...head, fontSize: 9, color: C.amber, border: `1px solid ${C.amber}` }}>
                    Add to plaza
                  </button>
                  <button onClick={() => setDropMode((d) => !d)} className="flex-1 rounded px-3 py-2"
                    style={{ ...head, fontSize: 9, background: dropMode ? C.teal : "transparent", color: dropMode ? "#0D1520" : C.teal, border: `1px solid ${C.teal}` }}>
                    {dropMode ? "Placing — click map" : "Place on map"}
                  </button>
                </div>
              </div>
            </Panel>

            <Panel title="Operations">
              <div className="flex flex-col gap-3">
                <Slider label="Arrivals"        value={cfg.spawnRate}     min={0}   max={2}   step={0.1} unit=" grp/s" onChange={(v) => setCfg((c) => ({ ...c, spawnRate: v }))} />
                <Slider label="Park capacity"   value={cfg.maxGuests}     min={30}  max={320} step={10}  unit=""       onChange={(v) => setCfg((c) => ({ ...c, maxGuests: v }))} />
                <Slider label="Min height"      value={cfg.minHeight}     min={90}  max={160} step={1}   unit="cm"     onChange={(v) => setCfg((c) => ({ ...c, minHeight: v }))} />
                <Slider label="Seat waist limit" value={cfg.maxGirth}     min={90}  max={160} step={1}   unit="cm"     onChange={(v) => setCfg((c) => ({ ...c, maxGirth: v }))} />
                <Slider label="Personal space"  value={cfg.personalSpace} min={2}   max={18}  step={1}   unit=" u"     onChange={(v) => setCfg((c) => ({ ...c, personalSpace: v }))} />
                <Slider label="Max dwell"       value={cfg.dwellMax}      min={5}   max={60}  step={1}   unit="s"      onChange={(v) => setCfg((c) => ({ ...c, dwellMax: v }))} />
                <div className="flex gap-4">
                  <Toggle label="Personal space" on={cfg.showSpace} onChange={(v) => setCfg((c) => ({ ...c, showSpace: v }))} />
                  <Toggle label="Queue path"     on={cfg.showQueue} onChange={(v) => setCfg((c) => ({ ...c, showQueue: v }))} />
                </div>
              </div>
            </Panel>

          </div>
        </div>
      </div>
    </div>
    </>
  );
}
