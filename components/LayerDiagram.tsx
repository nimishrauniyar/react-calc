"use client";

import { useState } from "react";

type Box = { id: string; x: number; y: number; w: number; title: string; sub: string; tone?: "accent" | "ok" | "plain"; external?: boolean };

const H = 52;

const BOXES: Box[] = [
  { id: "docs", x: 36, y: 96, w: 104, title: "API DOCS", sub: "untrusted input", external: true },
  { id: "network", x: 210, y: 196, w: 160, title: "SERVER FETCHING", sub: "no private targets" },
  { id: "generation", x: 210, y: 96, w: 160, title: "GENERATION", sub: "checked against spec", tone: "accent" },
  { id: "manifest", x: 410, y: 96, w: 116, title: "MANIFEST", sub: "JSON, never code", tone: "plain" },
  { id: "requests", x: 566, y: 96, w: 204, title: "EVERY REQUEST", sub: "GET · https · host lock", tone: "accent" },
  { id: "data", x: 566, y: 196, w: 204, title: "PERSONAL DATA", sub: "masked before it is kept" },
  { id: "gate", x: 566, y: 296, w: 204, title: "PRODUCTION GATE", sub: "signed replay, hashes match", tone: "ok" },
  { id: "secrets", x: 210, y: 296, w: 160, title: "KEYS AND TOKENS", sub: "memory only, scrubbed" },
  { id: "limits", x: 386, y: 296, w: 140, title: "CAPS", sub: "calls, records, time" },
  { id: "api", x: 856, y: 96, w: 108, title: "TARGET API", sub: "read only", external: true },
];

/** Orthogonal connectors as polylines. Each ends in an arrowhead. */
const WIRES: { d: string; ends: [string, string]; label?: { x: number; y: number; text: string; rotate?: boolean } }[] = [
  { d: "M88 148 V222 H210", ends: ["docs", "network"], label: { x: 96, y: 212, text: "fetch" } },
  { d: "M290 196 V148", ends: ["network", "generation"], label: { x: 297, y: 176, text: "docs text" } },
  { d: "M370 122 H410", ends: ["generation", "manifest"] },
  { d: "M526 122 H566", ends: ["manifest", "requests"] },
  { d: "M770 122 H856", ends: ["requests", "api"], label: { x: 790, y: 114, text: "GET" } },
  { d: "M910 148 V222 H770", ends: ["api", "data"], label: { x: 840, y: 214, text: "responses" } },
  { d: "M668 248 V296", ends: ["data", "gate"], label: { x: 675, y: 276, text: "masked fixtures" } },
  { d: "M566 322 H546 V138 H566", ends: ["gate", "requests"], label: { x: 541, y: 236, text: "unlocks production", rotate: true } },
];

const PORTS = [
  [180, 222],
  [820, 122],
  [820, 222],
];

export function LayerDiagram() {
  const [hot, setHot] = useState<string | null>(null);
  const lit = (w: (typeof WIRES)[number]) => !!hot && w.ends.includes(hot);
  const near = (id: string) => !hot || hot === id || WIRES.some((w) => lit(w) && w.ends.includes(id));
  return (
    <figure className="mt-6 overflow-x-auto border border-line bg-panel">
      <svg viewBox="0 0 1000 392" role="img" aria-labelledby="fig-title fig-desc" className="block w-full min-w-[760px]">
        <title id="fig-title">Guardrail layers</title>
        <desc id="fig-desc">
          Docs are fetched through the server-side fetch guard and fed to generation, which produces a validated manifest. Every request the manifest makes is GET only, https only and host locked. Responses are masked before they are kept, masked fixtures feed the signed replay, and the replay unlocks production. Keys, tokens and caps apply at every stage.
        </desc>
        <defs>
          <marker id="arrow" viewBox="0 0 8 8" refX="7.5" refY="4" markerWidth="8" markerHeight="8" orient="auto-start-reverse">
            <path d="M0 0 L8 4 L0 8 z" className="fill-ink" />
          </marker>
          <marker id="arrow-hot" viewBox="0 0 8 8" refX="7.5" refY="4" markerWidth="8" markerHeight="8" orient="auto-start-reverse">
            <path d="M0 0 L8 4 L0 8 z" className="fill-accent" />
          </marker>
        </defs>

        <rect x="10" y="10" width="980" height="372" rx="6" className="fill-none stroke-faint" strokeWidth="1.25" strokeDasharray="0.5 5" strokeLinecap="round" />
        <text x="28" y="38" className="fill-faint font-mono text-[10px] tracking-[0.12em]">FIG. 01 · GUARDRAIL LAYERS</text>
        <text x="972" y="38" textAnchor="end" className="fill-faint font-mono text-[10px] tracking-[0.12em]">SOLID = DATA FLOW · BOX = ENFORCED LAYER</text>

        <rect x="180" y="66" width="640" height="300" rx="10" className="fill-none stroke-ink" strokeWidth="1" />
        <rect x="192" y="58" width="292" height="16" className="fill-panel" />
        <text x="198" y="70" className="fill-ink font-mono text-[10px] tracking-[0.1em]">THIS APP · CSP · NO-STORE · RATE LIMITS</text>

        <line x1="210" y1="284" x2="526" y2="284" className="stroke-line-strong" strokeWidth="1" />
        <text x="210" y="279" className="fill-faint font-mono text-[9.5px] tracking-[0.1em]">APPLY AT EVERY STAGE</text>

        {WIRES.map((w) => (
          <g key={w.d}>
            <path d={w.d} className={`fill-none transition-[stroke,opacity] duration-200 ${lit(w) ? "stroke-accent" : "stroke-ink"} ${hot && !lit(w) ? "opacity-25" : ""}`} strokeWidth={lit(w) ? 1.5 : 1} markerEnd={lit(w) ? "url(#arrow-hot)" : "url(#arrow)"} />
            {lit(w) && <path d={w.d} className="march fill-none stroke-white" strokeWidth="1.5" strokeDasharray="3 13" />}
            {w.label && (
              <text
                x={w.label.x}
                y={w.label.y}
                transform={w.label.rotate ? `rotate(-90 ${w.label.x} ${w.label.y})` : undefined}
                textAnchor={w.label.rotate ? "middle" : "start"}
                className={`font-mono text-[9.5px] transition-colors duration-200 ${lit(w) ? "fill-accent-ink" : "fill-muted"}`}
              >
                {w.label.text}
              </text>
            )}
          </g>
        ))}

        {PORTS.map(([x, y]) => (
          <rect key={`${x}-${y}`} x={x - 3} y={y - 3} width="6" height="6" className="fill-panel stroke-ink" strokeWidth="1" />
        ))}

        {BOXES.map((b) => {
          const fill = b.tone === "accent" ? "fill-accent-soft" : b.tone === "ok" ? "fill-ok-soft" : b.tone === "plain" ? "fill-paper" : "fill-panel";
          const stroke = b.tone === "accent" ? "stroke-accent" : b.tone === "ok" ? "stroke-ok" : "stroke-ink";
          const body = (
            <g
              className={`transition-opacity duration-200 ${near(b.id) ? "" : "opacity-35"}`}
              onMouseEnter={() => setHot(b.id)}
              onMouseLeave={() => setHot(null)}
              onFocus={() => setHot(b.id)}
              onBlur={() => setHot(null)}
            >
              <rect x={b.x} y={b.y} width={b.w} height={H} rx="4" className={`${fill} ${stroke}`} strokeWidth="1" strokeDasharray={b.external ? "4 3" : undefined} />
              <text x={b.x + 12} y={b.y + 22} className="fill-ink font-mono text-[10.5px] font-medium tracking-[0.08em]">{b.title}</text>
              <text x={b.x + 12} y={b.y + 39} className="fill-muted text-[11px]">{b.sub}</text>
            </g>
          );
          return b.external ? <g key={b.id}>{body}</g> : <a key={b.id} href={`#${b.id}`} aria-label={`${b.title.toLowerCase()} section`}>{body}</a>;
        })}
      </svg>
    </figure>
  );
}
