"use client";
import { C, head, mono } from "@/lib/constants";

interface PanelProps {
  title: string;
  right?: React.ReactNode;
  children: React.ReactNode;
  pad?: boolean;
}

export function Panel({ title, right, children, pad = true }: PanelProps) {
  return (
    <div
      className="flex flex-col rounded"
      style={{ background: C.panel, border: `1px solid ${C.line}` }}
    >
      <div
        className="flex items-center justify-between px-3 py-2"
        style={{ borderBottom: `1px solid ${C.line}` }}
      >
        <span style={{ ...head, fontSize: 9.5, color: C.dim }}>{title}</span>
        {right}
      </div>
      <div className={pad ? "p-3" : ""}>{children}</div>
    </div>
  );
}

interface StatProps {
  label: string;
  value: React.ReactNode;
  unit?: string;
  accent?: string;
}

export function Stat({ label, value, unit, accent }: StatProps) {
  return (
    <div className="flex flex-col">
      <span style={{ ...head, fontSize: 8, color: C.faint }}>{label}</span>
      <span style={{ ...mono, fontSize: 17, color: accent || C.ink, lineHeight: 1.25 }}>
        {value}
        {unit && <span style={{ fontSize: 9, color: C.faint, marginLeft: 3 }}>{unit}</span>}
      </span>
    </div>
  );
}

interface SliderProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  unit?: string;
  onChange: (v: number) => void;
}

export function Slider({ label, value, min, max, step, unit, onChange }: SliderProps) {
  return (
    <label className="flex flex-col gap-1">
      <span className="flex justify-between" style={{ ...mono, fontSize: 9.5, color: C.dim }}>
        <span>{label}</span>
        <span style={{ color: C.ink }}>{value}{unit}</span>
      </span>
      <input
        type="range"
        min={min} max={max} step={step} value={value}
        onChange={(e) => onChange(parseFloat(e.target.value))}
        className="w-full"
        style={{ accentColor: C.amber, height: 14 }}
      />
    </label>
  );
}

interface ToggleProps {
  label: string;
  on: boolean;
  onChange: (v: boolean) => void;
}

export function Toggle({ label, on, onChange }: ToggleProps) {
  return (
    <button
      onClick={() => onChange(!on)}
      className="flex items-center gap-2 py-1"
      style={{ ...mono, fontSize: 9.5, color: on ? C.teal : C.faint }}
    >
      <span
        className="inline-block rounded-sm"
        style={{
          width: 9, height: 9,
          background: on ? C.teal : "transparent",
          border: `1px solid ${on ? C.teal : C.line2}`,
        }}
      />
      {label}
    </button>
  );
}

interface BarProps {
  label: string;
  v: number;
  max: number;
  color: string;
}

export function Bar({ label, v, max, color }: BarProps) {
  const pct = Math.min(100, Math.max(0, (v / (max || 1)) * 100));
  return (
    <div className="flex flex-col gap-1">
      <div className="flex justify-between" style={{ ...mono, fontSize: 9, color: C.faint }}>
        <span>{label}</span>
        <span style={{ color: C.ink }}>{Math.round(v)}</span>
      </div>
      <div className="h-1.5 w-full rounded-sm" style={{ background: C.line }}>
        <div
          className="h-full rounded-sm"
          style={{ width: pct + "%", background: color, transition: "width 140ms linear" }}
        />
      </div>
    </div>
  );
}
