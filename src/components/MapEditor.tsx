"use client";
/* ============================================================
   MapEditor.tsx — in-browser map editor
   ─────────────────────────────────────────────────────────
   Modes
     Wall    – paint solid boundary cells (blocks agents)
     Erase   – remove boundary cells
     Queue   – drag existing queue waypoints / click to insert
     Select  – reserved for future object selection

   The editor writes directly to W.mapData.boundary and
   W.queuePts (then rebuilds W.queuePath).  All changes are
   live – the simulation reads the same memory.
   ============================================================ */

import React, {
  useRef, useEffect, useState, useCallback,
} from "react";
import {
  C, W_W, W_H, QUEUE_PTS as DEFAULT_QUEUE_PTS,
  PLAZA, APPROACH_Y, EXIT_RUN_X, PLATFORM, GATE_Y, SEATS,
  LANE_HALF, KIOSKS, TRIGGER_KINDS, head, mono,
} from "@/lib/constants";
import { clamp } from "@/lib/math";
import { TRACK } from "@/lib/path";
import { gatePos } from "@/lib/ride";
import { rebuildQueuePath } from "@/lib/world";
import { paintCircle } from "@/lib/mapData";
import { strokePath, roundRect } from "@/lib/render";
import type { World, Vec2 } from "@/lib/types";

/* ---------- types ---------- */
type EditorTool = "wall" | "erase" | "queue" | "select";

interface Props {
  worldRef: React.RefObject<World | null>;
  onClose: () => void;
}

/* ---------- helpers ---------- */
/** Project point P onto segment AB, return t ∈ [0,1] and distance. */
function projectOnSegment(
  px: number, py: number,
  ax: number, ay: number,
  bx: number, by: number
): { t: number; dist: number } {
  const abx = bx - ax, aby = by - ay;
  const len2 = abx * abx + aby * aby || 1e-9;
  const t    = clamp(((px - ax) * abx + (py - ay) * aby) / len2, 0, 1);
  const qx   = ax + t * abx, qy = ay + t * aby;
  return { t, dist: Math.hypot(px - qx, py - qy) };
}

/** Find the best insertion index for a new waypoint at (wx, wy). */
function bestInsertIdx(pts: Vec2[], wx: number, wy: number): number {
  let best = pts.length, bestD = Infinity;
  for (let i = 0; i < pts.length - 1; i++) {
    const { dist } = projectOnSegment(wx, wy, pts[i].x, pts[i].y, pts[i + 1].x, pts[i + 1].y);
    if (dist < bestD) { bestD = dist; best = i + 1; }
  }
  return best;
}

/* ============================================================ */
export default function MapEditor({ worldRef, onClose }: Props) {
  const canvasRef  = useRef<HTMLCanvasElement>(null);

  const [tool,       setTool]      = useState<EditorTool>("wall");
  const [brushSize,  setBrushSize] = useState(20);        // world-px radius
  const [showBounds, setShowBounds] = useState(true);
  const [showPath,   setShowPath]   = useState(true);
  const [showTrack,  setShowTrack]  = useState(true);

  /** Index of the currently dragged/hovered queue waypoint, or -1. */
  const dragPtRef    = useRef(-1);
  const hovPtRef     = useRef(-1);
  const isDownRef    = useRef(false);
  const lastPosRef   = useRef<{ x: number; y: number } | null>(null);

  /* ---------- world → canvas coords ---------- */
  const toWorld = useCallback((e: React.MouseEvent<HTMLCanvasElement> | MouseEvent) => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const r = canvas.getBoundingClientRect();
    return {
      x: ((e.clientX - r.left) / r.width)  * W_W,
      y: ((e.clientY - r.top)  / r.height) * W_H,
    };
  }, []);

  /* ---------- draw loop ---------- */
  const redraw = useCallback(() => {
    const canvas = canvasRef.current;
    const W      = worldRef.current;
    if (!canvas || !W) return;
    const ctx = canvas.getContext("2d")!;

    /* ── background reference scene (dim) ─────────────────── */
    ctx.save();
    ctx.globalAlpha = 0.28;

    // ground + grid
    ctx.fillStyle = C.ground;
    ctx.fillRect(0, 0, W_W, W_H);
    ctx.strokeStyle = "rgba(78,214,192,0.08)";
    ctx.lineWidth = 1;
    for (let x = 0; x <= W_W; x += 40) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, W_H); ctx.stroke(); }
    for (let y = 0; y <= W_H; y += 40) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W_W, y); ctx.stroke(); }

    // plaza
    ctx.fillStyle = C.paved;
    roundRect(ctx, PLAZA.x, PLAZA.y, PLAZA.w, PLAZA.h, 14); ctx.fill();
    ctx.fillRect(EXIT_RUN_X - 20, 40, 40, 26);
    ctx.fillRect(1100, 40, 40, 570);
    ctx.fillRect(1040, 40, 100, 26);
    ctx.fillRect(350, 600, 120, 40);
    ctx.fillRect(660, APPROACH_Y - 16, 380, 32);

    // queue lane
    ctx.strokeStyle = C.paved2;
    ctx.lineWidth   = LANE_HALF * 2;
    ctx.lineJoin    = "round"; ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(W.queuePts[0].x, W.queuePts[0].y);
    for (const p of W.queuePts.slice(1)) ctx.lineTo(p.x, p.y);
    ctx.stroke();

    // kiosks
    for (const k of KIOSKS) {
      ctx.fillStyle = "#22334A"; ctx.beginPath(); ctx.arc(k.x, k.y, k.r, 0, 7); ctx.fill();
    }

    // track (optional)
    if (showTrack) {
      ctx.strokeStyle = "#243447"; ctx.lineWidth = 13;
      strokePath(ctx, TRACK.pts);
    }

    // platform
    ctx.fillStyle = "#1E2C3D";
    roundRect(ctx, PLATFORM.x, PLATFORM.y, PLATFORM.w, PLATFORM.h, 4); ctx.fill();
    for (let i = 0; i < SEATS; i++) {
      const gp = gatePos(i);
      ctx.strokeStyle = C.line2; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(gp.x - 9, gp.y); ctx.lineTo(gp.x + 9, gp.y); ctx.stroke();
    }
    ctx.restore(); // restore globalAlpha

    /* ── opaque editor overlays ────────────────────────────── */

    // boundary cells
    if (showBounds) {
      const md = W.mapData;
      for (let r = 0; r < md.rows; r++) {
        for (let c = 0; c < md.cols; c++) {
          if (!md.boundary[r * md.cols + c]) continue;
          ctx.fillStyle = "rgba(255,92,108,0.62)";
          ctx.fillRect(c * md.cellSize, r * md.cellSize, md.cellSize, md.cellSize);
        }
      }
      // cell grid overlay (thin, so you can see the cell resolution)
      ctx.strokeStyle = "rgba(255,92,108,0.12)";
      ctx.lineWidth   = 0.5;
      for (let c = 0; c <= md.cols; c++) {
        ctx.beginPath(); ctx.moveTo(c * md.cellSize, 0); ctx.lineTo(c * md.cellSize, W_H); ctx.stroke();
      }
      for (let r = 0; r <= md.rows; r++) {
        ctx.beginPath(); ctx.moveTo(0, r * md.cellSize); ctx.lineTo(W_W, r * md.cellSize); ctx.stroke();
      }
    }

    // brush preview at last mouse position
    if (lastPosRef.current && (tool === "wall" || tool === "erase") && !isDownRef.current) {
      ctx.beginPath();
      ctx.arc(lastPosRef.current.x, lastPosRef.current.y, brushSize, 0, Math.PI * 2);
      ctx.strokeStyle = tool === "wall" ? "rgba(255,92,108,0.7)" : "rgba(78,214,192,0.7)";
      ctx.lineWidth   = 1.5;
      ctx.stroke();
      ctx.fillStyle   = tool === "wall" ? "rgba(255,92,108,0.08)" : "rgba(78,214,192,0.08)";
      ctx.fill();
    }

    // queue path + waypoint handles
    if (showPath) {
      const pts = W.queuePts;

      // path line
      ctx.strokeStyle = tool === "queue" ? C.amber : "rgba(255,176,32,0.45)";
      ctx.lineWidth   = tool === "queue" ? 2 : 1.5;
      ctx.setLineDash([6, 5]);
      ctx.beginPath();
      pts.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
      ctx.stroke();
      ctx.setLineDash([]);

      // waypoint handles
      pts.forEach((p, i) => {
        const dragging = dragPtRef.current === i;
        const hovered  = hovPtRef.current  === i;
        const r        = dragging ? 9 : hovered ? 8 : 6;

        ctx.fillStyle   = dragging ? C.amber : hovered ? "#FFCA50" : "rgba(255,176,32,0.75)";
        ctx.strokeStyle = dragging || hovered ? "#FFFFFF" : C.line2;
        ctx.lineWidth   = 1.5;
        ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
        ctx.fill(); ctx.stroke();

        ctx.fillStyle   = dragging || hovered ? "#0D1520" : C.ink;
        ctx.font        = `${dragging ? 9 : 8}px ui-monospace, monospace`;
        ctx.textAlign   = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(String(i), p.x, p.y);
        ctx.textBaseline = "alphabetic";
      });

      // segment index labels (shown in queue mode only)
      if (tool === "queue") {
        ctx.fillStyle = C.teal;
        ctx.font      = "8px ui-monospace, monospace";
        for (let i = 0; i < pts.length - 1; i++) {
          const mx = (pts[i].x + pts[i + 1].x) / 2;
          const my = (pts[i].y + pts[i + 1].y) / 2;
          ctx.fillText(`seg ${i}`, mx, my - 8);
        }
      }
    }

    /* ── ruler / coordinates ───────────────────────────────── */
    if (lastPosRef.current) {
      const { x, y } = lastPosRef.current;
      ctx.fillStyle = C.faint;
      ctx.font      = "9px ui-monospace, monospace";
      ctx.textAlign = "left";
      ctx.fillText(`${x.toFixed(0)}, ${y.toFixed(0)}`, 8, W_H - 8);
    }
  }, [tool, brushSize, showBounds, showPath, showTrack, worldRef]);

  /* rAF loop */
  useEffect(() => {
    let raf: number;
    const loop = () => { redraw(); raf = requestAnimationFrame(loop); };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [redraw]);

  /* ---------- interaction ---------- */
  const onMouseDown = useCallback((e: React.MouseEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    isDownRef.current = true;
    const { x, y } = toWorld(e);
    const W = worldRef.current;
    if (!W) return;

    if (tool === "wall")  { paintCircle(W.mapData, x, y, brushSize, true);  return; }
    if (tool === "erase") { paintCircle(W.mapData, x, y, brushSize, false); return; }

    if (tool === "queue") {
      // check if clicking near an existing handle
      const hit = W.queuePts.findIndex((p) => Math.hypot(p.x - x, p.y - y) < 12);
      if (hit >= 0) {
        dragPtRef.current = hit;
        return;
      }
      // right-click (button 2) on existing handle — handled in onContextMenu
      // otherwise insert a new waypoint
      const idx = bestInsertIdx(W.queuePts, x, y);
      W.queuePts.splice(idx, 0, { x, y });
      rebuildQueuePath(W);
      dragPtRef.current = idx;
    }
  }, [tool, brushSize, toWorld, worldRef]);

  const onMouseMove = useCallback((e: React.MouseEvent<HTMLCanvasElement>) => {
    const { x, y } = toWorld(e);
    lastPosRef.current = { x, y };
    const W = worldRef.current;
    if (!W) return;

    // update hover
    if (tool === "queue") {
      hovPtRef.current = W.queuePts.findIndex((p) => Math.hypot(p.x - x, p.y - y) < 12);
    } else {
      hovPtRef.current = -1;
    }

    if (!isDownRef.current) return;

    if (tool === "wall")  { paintCircle(W.mapData, x, y, brushSize, true);  return; }
    if (tool === "erase") { paintCircle(W.mapData, x, y, brushSize, false); return; }

    if (tool === "queue" && dragPtRef.current >= 0) {
      W.queuePts[dragPtRef.current] = { x, y };
      rebuildQueuePath(W);
    }
  }, [tool, brushSize, toWorld, worldRef]);

  const onMouseUp = useCallback(() => {
    isDownRef.current  = false;
    dragPtRef.current  = -1;
  }, []);

  const onMouseLeave = useCallback(() => {
    lastPosRef.current = null;
    hovPtRef.current   = -1;
    isDownRef.current  = false;
    dragPtRef.current  = -1;
  }, []);

  const onContextMenu = useCallback((e: React.MouseEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    if (tool !== "queue") return;
    const W = worldRef.current;
    if (!W) return;
    const { x, y } = toWorld(e);
    const hit = W.queuePts.findIndex((p) => Math.hypot(p.x - x, p.y - y) < 14);
    if (hit >= 0 && W.queuePts.length > 2) {
      W.queuePts.splice(hit, 1);
      rebuildQueuePath(W);
    }
  }, [tool, toWorld, worldRef]);

  /* ---------- toolbar actions ---------- */
  const clearBoundary = () => {
    const W = worldRef.current;
    if (W) W.mapData.boundary.fill(0);
  };

  const resetQueuePath = () => {
    const W = worldRef.current;
    if (!W) return;
    W.queuePts = DEFAULT_QUEUE_PTS.map((p) => ({ ...p }));
    rebuildQueuePath(W);
  };

  const exportMap = () => {
    const W = worldRef.current;
    if (!W) return;
    const obj = {
      queuePts: W.queuePts,
      boundary: Array.from(W.mapData.boundary),
      cellSize: W.mapData.cellSize,
      cols:     W.mapData.cols,
      rows:     W.mapData.rows,
    };
    const blob = new Blob([JSON.stringify(obj, null, 2)], { type: "application/json" });
    const a    = document.createElement("a");
    a.href     = URL.createObjectURL(blob);
    a.download = "circuit01-map.json";
    a.click();
  };

  /* ---------- tool button helper ---------- */
  const ToolBtn = ({
    id, label, icon,
  }: { id: EditorTool; label: string; icon: string }) => (
    <button
      onClick={() => setTool(id)}
      title={label}
      className="flex flex-col items-center gap-0.5 rounded px-3 py-2 text-xs"
      style={{
        ...mono,
        background: tool === id ? C.panel2 : "transparent",
        color:      tool === id ? C.teal  : C.dim,
        border: `1px solid ${tool === id ? C.teal : C.line}`,
        minWidth: 56,
      }}
    >
      <span style={{ fontSize: 16 }}>{icon}</span>
      <span>{label}</span>
    </button>
  );

  /* ---------- render ---------- */
  return (
    <div
      className="flex h-screen w-screen flex-col overflow-hidden"
      style={{ background: C.ground, color: C.ink }}
    >
      {/* ── toolbar ──────────────────────────────────────────── */}
      <div
        className="flex flex-wrap items-center gap-3 px-4 py-2"
        style={{ background: C.deck, borderBottom: `1px solid ${C.line}` }}
      >
        {/* title */}
        <div className="mr-2">
          <div style={{ ...head, fontSize: 9, color: C.amber }}>Map Editor</div>
          <div style={{ ...mono, fontSize: 11, color: C.ink }}>Circuit 01</div>
        </div>

        {/* tools */}
        <div className="flex gap-1.5">
          <ToolBtn id="wall"   label="Wall"   icon="🧱" />
          <ToolBtn id="erase"  label="Erase"  icon="⬜" />
          <ToolBtn id="queue"  label="Queue"  icon="↩" />
        </div>

        {/* brush size (wall / erase) */}
        {(tool === "wall" || tool === "erase") && (
          <label className="flex items-center gap-2" style={{ ...mono, fontSize: 10, color: C.dim }}>
            Brush
            <input
              type="range" min={4} max={80} step={2} value={brushSize}
              onChange={(e) => setBrushSize(parseInt(e.target.value))}
              style={{ accentColor: C.amber, width: 90 }}
            />
            <span style={{ color: C.ink, minWidth: 28 }}>{brushSize}px</span>
          </label>
        )}

        {/* queue tool hint */}
        {tool === "queue" && (
          <span style={{ ...mono, fontSize: 9.5, color: C.faint }}>
            drag handle · click empty = insert · right-click = remove
          </span>
        )}

        {/* spacer */}
        <div className="flex-1" />

        {/* layer toggles */}
        <div className="flex gap-2" style={{ ...mono, fontSize: 9.5 }}>
          {[
            { key: "bounds", label: "Walls",  val: showBounds, set: setShowBounds },
            { key: "path",   label: "Queue",  val: showPath,   set: setShowPath   },
            { key: "track",  label: "Track",  val: showTrack,  set: setShowTrack  },
          ].map(({ key, label, val, set }) => (
            <button key={key} onClick={() => set((v: boolean) => !v)}
              className="flex items-center gap-1 px-2 py-1 rounded"
              style={{ color: val ? C.teal : C.faint, border: `1px solid ${val ? C.teal : C.line}` }}>
              <span style={{ display: "inline-block", width: 8, height: 8, borderRadius: 2, background: val ? C.teal : "transparent", border: `1px solid ${val ? C.teal : C.line2}` }} />
              {label}
            </button>
          ))}
        </div>

        {/* actions */}
        <div className="flex gap-1.5">
          <button onClick={clearBoundary} className="rounded px-3 py-1.5"
            style={{ ...head, fontSize: 8.5, color: C.alert, border: `1px solid ${C.alert}` }}>
            Clear walls
          </button>
          {tool === "queue" && (
            <button onClick={resetQueuePath} className="rounded px-3 py-1.5"
              style={{ ...head, fontSize: 8.5, color: C.amber, border: `1px solid ${C.amber}` }}>
              Reset path
            </button>
          )}
          <button onClick={exportMap} className="rounded px-3 py-1.5"
            style={{ ...head, fontSize: 8.5, color: C.teal, border: `1px solid ${C.teal}` }}>
            Export JSON
          </button>
          <button onClick={onClose} className="rounded px-4 py-1.5"
            style={{ ...head, fontSize: 8.5, background: C.amber, color: "#0D1520" }}>
            ← Back to sim
          </button>
        </div>
      </div>

      {/* ── canvas area ──────────────────────────────────────── */}
      <div className="relative flex flex-1 overflow-hidden items-center justify-center" style={{ background: "#0A1017" }}>
        <canvas
          ref={canvasRef}
          width={W_W}
          height={W_H}
          onMouseDown={onMouseDown}
          onMouseMove={onMouseMove}
          onMouseUp={onMouseUp}
          onMouseLeave={onMouseLeave}
          onContextMenu={onContextMenu}
          style={{
            maxWidth:  "100%",
            maxHeight: "100%",
            display:   "block",
            cursor:    tool === "wall" || tool === "erase" ? "crosshair"
                     : tool === "queue" ? "cell"
                     : "default",
          }}
        />
      </div>

      {/* ── status bar ───────────────────────────────────────── */}
      <div
        className="flex gap-6 px-4 py-1.5"
        style={{ ...mono, fontSize: 9, color: C.faint, background: C.deck, borderTop: `1px solid ${C.line}` }}
      >
        <span>
          <span style={{ color: C.dim }}>Tool:</span>{" "}
          <span style={{ color: C.ink }}>{tool}</span>
        </span>
        {(tool === "wall" || tool === "erase") && (
          <span>
            <span style={{ color: C.dim }}>Brush radius:</span>{" "}
            <span style={{ color: C.ink }}>{brushSize}px world</span>
          </span>
        )}
        {tool === "queue" && worldRef.current && (
          <span>
            <span style={{ color: C.dim }}>Waypoints:</span>{" "}
            <span style={{ color: C.ink }}>{worldRef.current.queuePts.length}</span>
          </span>
        )}
        <span style={{ marginLeft: "auto" }}>
          Boundary cell = {worldRef.current?.mapData.cellSize ?? 8}px ·
          grid {worldRef.current?.mapData.cols ?? "?"} × {worldRef.current?.mapData.rows ?? "?"} ·
          <span style={{ color: C.amber }}> agent radius varies by build weight</span>
        </span>
      </div>
    </div>
  );
}
