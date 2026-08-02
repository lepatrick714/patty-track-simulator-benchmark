/* ============================================================
   render.ts — canvas draw pass (pure side-effects, no React)
   ============================================================ */

import {
  C, W_W, W_H, PLAZA, APPROACH_Y, EXIT_RUN_X,
  PLATFORM, GATE_Y, SEATS, LANE_HALF,
  KIOSKS, TRIGGER_KINDS,
} from "./constants";
import { clamp } from "./math";
import { QUEUE, TRACK } from "./path";
import { gatePos } from "./ride";
import type { World } from "./types";

/* ---------- canvas helpers ---------- */
export function strokePath(ctx: CanvasRenderingContext2D, pts: { x: number; y: number }[]): void {
  ctx.lineJoin = "round";
  ctx.lineCap  = "round";
  ctx.beginPath();
  pts.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
  ctx.stroke();
}

export function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number, y: number, w: number, h: number, r: number
): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y,     x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x,     y + h, r);
  ctx.arcTo(x,     y + h, x,     y,     r);
  ctx.arcTo(x,     y,     x + w, y,     r);
  ctx.closePath();
}

/* ---------- main draw ---------- */
export function draw(ctx: CanvasRenderingContext2D, W: World): void {
  // background grid
  ctx.fillStyle = C.ground;
  ctx.fillRect(0, 0, W_W, W_H);
  ctx.strokeStyle = "rgba(78,214,192,0.045)";
  ctx.lineWidth   = 1;
  for (let x = 0; x <= W_W; x += 40) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, W_H); ctx.stroke(); }
  for (let y = 0; y <= W_H; y += 40) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W_W, y); ctx.stroke(); }

  // plaza + walkways
  ctx.fillStyle = C.paved;
  roundRect(ctx, PLAZA.x, PLAZA.y, PLAZA.w, PLAZA.h, 14); ctx.fill();
  ctx.fillRect(EXIT_RUN_X - 20, 40, 40, 26);
  ctx.fillRect(1100, 40, 40, 570);
  ctx.fillRect(1040, 40, 100, 26);
  ctx.fillRect(350, 600, 120, 40);
  ctx.fillRect(660, APPROACH_Y - 16, 380, 32);

  // queue lane surface
  ctx.strokeStyle = C.paved2;
  ctx.lineWidth   = LANE_HALF * 2;
  ctx.lineJoin    = "round";
  ctx.lineCap     = "round";
  ctx.beginPath();
  ctx.moveTo(W.queuePts[0].x, W.queuePts[0].y);
  for (const p of W.queuePts.slice(1)) ctx.lineTo(p.x, p.y);
  ctx.stroke();

  if (W.cfg.showQueue) {
    ctx.strokeStyle = "rgba(255,176,32,0.20)";
    ctx.lineWidth   = 1.5;
    ctx.setLineDash([5, 7]);
    ctx.beginPath();
    ctx.moveTo(W.queuePts[0].x, W.queuePts[0].y);
    for (const p of W.queuePts.slice(1)) ctx.lineTo(p.x, p.y);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  // kiosks
  for (const k of KIOSKS) {
    ctx.fillStyle   = "#22334A";
    ctx.beginPath(); ctx.arc(k.x, k.y, k.r, 0, 7); ctx.fill();
    ctx.strokeStyle = C.line2; ctx.lineWidth = 1.5; ctx.stroke();
    ctx.fillStyle   = C.faint;
    ctx.font        = "8px ui-monospace, monospace";
    ctx.textAlign   = "center";
    ctx.fillText(k.label, k.x, k.y + 3);
  }

  // track bed
  ctx.strokeStyle = "#0A1017"; ctx.lineWidth = 20;
  strokePath(ctx, TRACK.pts);
  ctx.strokeStyle = "#243447"; ctx.lineWidth = 13;
  strokePath(ctx, TRACK.pts);

  // ties
  ctx.strokeStyle = "rgba(140,170,200,0.22)"; ctx.lineWidth = 1.6;
  for (let s = 0; s < TRACK.length; s += 13) {
    const p = TRACK.at(s);
    ctx.beginPath();
    ctx.moveTo(p.x - p.ty * 6.5, p.y + p.tx * 6.5);
    ctx.lineTo(p.x + p.ty * 6.5, p.y - p.tx * 6.5);
    ctx.stroke();
  }

  // rails
  ctx.strokeStyle = "rgba(201,216,230,0.5)"; ctx.lineWidth = 1.4;
  for (const off of [-4.6, 4.6]) {
    ctx.beginPath();
    TRACK.pts.forEach((p, i) => {
      const q = TRACK.at(TRACK.cum[Math.min(i, TRACK.cum.length - 1)]);
      const x = q.x - q.ty * off, y = q.y + q.tx * off;
      i ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
    });
    ctx.stroke();
  }

  // trigger markers
  for (const t of W.triggers) {
    const k = TRIGGER_KINDS[t.kind];
    const a = TRACK.at(t.pos * TRACK.length);
    const b = TRACK.at((t.pos + t.width) * TRACK.length);
    ctx.strokeStyle = k.color + "66"; ctx.lineWidth = 15;
    ctx.beginPath();
    const steps = 10;
    for (let i = 0; i <= steps; i++) {
      const p = TRACK.at((t.pos + (t.width * i) / steps) * TRACK.length);
      i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y);
    }
    ctx.stroke();
    ctx.fillStyle = k.color;
    ctx.beginPath(); ctx.arc(a.x, a.y, 3.4, 0, 7); ctx.fill();
    ctx.font      = "8px ui-monospace, monospace";
    ctx.textAlign = "center";
    ctx.fillStyle = k.color;
    ctx.fillText(t.kind, (a.x + b.x) / 2, (a.y + b.y) / 2 - 13);
  }

  // platform
  ctx.fillStyle = "#1E2C3D";
  roundRect(ctx, PLATFORM.x, PLATFORM.y, PLATFORM.w, PLATFORM.h, 4); ctx.fill();
  ctx.strokeStyle = C.line2; ctx.lineWidth = 1; ctx.stroke();
  for (let i = 0; i < SEATS; i++) {
    const gp = gatePos(i);
    ctx.strokeStyle = W.ride.assigned[i] ? C.amber : C.line2;
    ctx.lineWidth   = 2;
    ctx.beginPath(); ctx.moveTo(gp.x - 9, gp.y); ctx.lineTo(gp.x + 9, gp.y); ctx.stroke();
  }
  ctx.fillStyle = C.faint; ctx.font = "9px ui-monospace, monospace"; ctx.textAlign = "left";
  ctx.fillText("STATION", PLATFORM.x + 6, PLATFORM.y + PLATFORM.h - 7);

  // height stick at queue entrance
  ctx.strokeStyle = C.amber; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(410, 578); ctx.lineTo(410, 604); ctx.stroke();
  ctx.fillStyle = C.amber; ctx.font = "8px ui-monospace, monospace"; ctx.textAlign = "right";
  ctx.fillText(W.cfg.minHeight + "cm", 406, 596);

  // guests
  for (const g of W.guests) {
    const grp   = W.byGroup.get(g.groupId);
    const hue   = grp ? grp.hue : 200;
    const light = 46 + (g.height - 100) * 0.13;
    const riding = g.state === "RIDING";

    if (W.cfg.showSpace && !riding) {
      ctx.fillStyle = `hsla(${hue},40%,60%,0.05)`;
      ctx.beginPath(); ctx.arc(g.pos.x, g.pos.y, g.radius + W.cfg.personalSpace, 0, 7); ctx.fill();
    }

    // drop shadow
    ctx.fillStyle = "rgba(0,0,0,0.35)";
    ctx.beginPath(); ctx.ellipse(g.pos.x + 1.2, g.pos.y + 1.6, g.radius, g.radius * 0.9, 0, 0, 7); ctx.fill();

    const sat = g.kind === "kid" ? 58 : g.kind === "teen" ? 50 : g.kind === "senior" ? 18 : 42;
    ctx.fillStyle   = `hsl(${hue},${sat}%,${light}%)`;
    ctx.beginPath(); ctx.arc(g.pos.x, g.pos.y, g.radius, 0, 7); ctx.fill();
    ctx.strokeStyle = `hsl(${hue},60%,${Math.min(88, light + 26)}%)`;
    ctx.lineWidth   = clamp((g.height - 96) / 100 * 1.8 + 0.4, 0.4, 2.4);
    ctx.stroke();

    if (g.note === "queasy") {
      ctx.fillStyle = "#7CFFB2";
      ctx.beginPath(); ctx.arc(g.pos.x, g.pos.y - g.radius - 3, 1.8, 0, 7); ctx.fill();
    }
    if (g.banned && g.note !== "queasy") {
      ctx.strokeStyle = C.alert; ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(g.pos.x - 3, g.pos.y - g.radius - 5);
      ctx.lineTo(g.pos.x + 3, g.pos.y - g.radius - 1);
      ctx.moveTo(g.pos.x + 3, g.pos.y - g.radius - 5);
      ctx.lineTo(g.pos.x - 3, g.pos.y - g.radius - 1);
      ctx.stroke();
    }
    if (W.selected === g.id) {
      ctx.strokeStyle = "#FFFFFF"; ctx.lineWidth = 1.4;
      ctx.beginPath(); ctx.arc(g.pos.x, g.pos.y, g.radius + 5, 0, 7); ctx.stroke();
      ctx.fillStyle = "#FFFFFF"; ctx.font = "9px ui-monospace, monospace"; ctx.textAlign = "center";
      ctx.fillText(g.name, g.pos.x, g.pos.y - g.radius - 9);
    }
  }

  // train
  const R   = W.ride;
  const p   = TRACK.at(R.s);
  const ang = Math.atan2(p.ty, p.tx);
  ctx.save();
  ctx.translate(p.x, p.y); ctx.rotate(ang);
  ctx.fillStyle = "rgba(0,0,0,0.4)";
  roundRect(ctx, -26, -8, 52, 16, 4); ctx.fill();
  ctx.fillStyle = R.state === "RUNNING" ? C.amber : "#5E7288";
  roundRect(ctx, -25, -7, 50, 14, 4); ctx.fill();
  ctx.fillStyle = "#0D1520";
  for (let i = 0; i < 4; i++) ctx.fillRect(-21 + i * 11, -4.5, 8, 9);
  ctx.restore();

  ctx.font      = "9px ui-monospace, monospace";
  ctx.textAlign = "left";
  ctx.fillStyle = C.dim;
  ctx.fillText(`${R.speed.toFixed(0)} u/s  ·  ${((R.s / TRACK.length) * 100).toFixed(0)}%`, p.x + 20, p.y - 12);
}
