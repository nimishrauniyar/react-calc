import type { ButtonHTMLAttributes, ReactNode } from "react";
import { DiffText } from "./motion";

export type Tone = "neutral" | "ok" | "warn" | "err" | "accent";

const TONES: Record<Tone, string> = {
  neutral: "bg-paper text-muted border-line",
  ok: "bg-ok-soft text-ok border-ok/25",
  warn: "bg-warn-soft text-warn border-warn/25",
  err: "bg-err-soft text-err border-err/25",
  accent: "bg-accent-soft text-accent-ink border-accent-line",
};

const INK: Record<Tone, string> = { neutral: "bg-faint", ok: "bg-ok", warn: "bg-warn", err: "bg-err", accent: "bg-accent" };

export function Badge({ tone = "neutral", children, mono = false }: { tone?: Tone; children: ReactNode; mono?: boolean }) {
  return <span className={`inline-flex items-center gap-1 rounded-md border px-1.5 py-px text-[11px] font-medium leading-4 ${mono ? "font-mono" : ""} ${TONES[tone]}`}>{children}</span>;
}

/**
 * Status without an icon: a small mark plus a mono word. Lists stay readable and no glyph repeats.
 * Waiting is a hollow diamond; a verdict morphs it into a filled square and diffs the word.
 */
export function Mark({ tone, children, className = "", delay = 0, busy = false }: { tone: Tone; children?: ReactNode; className?: string; delay?: number; busy?: boolean }) {
  const text = { neutral: "text-faint", ok: "text-ok", warn: "text-warn", err: "text-err", accent: "text-accent" }[tone];
  const shape = tone === "neutral" ? "rotate-45 scale-[0.8] border-faint bg-transparent" : `rotate-0 border-transparent ${INK[tone]}`;
  return (
    <span className={`inline-flex shrink-0 items-center gap-1.5 font-mono text-[10.5px] font-medium uppercase tracking-[0.08em] transition-colors duration-300 ${text} ${className}`} style={{ transitionDelay: `${delay}ms` }}>
      <span
        className={`block size-1.5 border transition-[transform,background-color,border-color] duration-[380ms] ease-[cubic-bezier(.3,1.5,.5,1)] ${shape} ${busy ? "animate-spin" : ""}`}
        style={{ transitionDelay: `${delay}ms` }}
      />
      {typeof children === "string" ? <DiffText text={children} delay={delay} /> : children}
    </span>
  );
}

export function Checkbox({ on }: { on: boolean }) {
  return (
    <span aria-hidden className={`relative grid size-4 shrink-0 place-items-center rounded-[4px] border transition-colors duration-200 ${on ? "border-accent bg-accent" : "border-line-strong bg-panel"}`}>
      <svg viewBox="0 0 16 16" className="size-3.5">
        <path d="M3.5 8.5 6.6 11.4 12.5 4.8" fill="none" stroke="white" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" pathLength={1} strokeDasharray="1" strokeDashoffset={on ? 0 : 1} className="transition-[stroke-dashoffset] duration-200 ease-out" style={{ transitionDelay: on ? "80ms" : "0ms" }} />
      </svg>
    </span>
  );
}

export function Button({ variant = "secondary", size = "md", className = "", ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "primary" | "accent" | "secondary" | "ghost" | "danger"; size?: "sm" | "md" }) {
  const v = {
    primary: "btn-primary",
    accent: "btn-primary",
    secondary: "btn-secondary",
    ghost: "bg-transparent text-muted hover:text-ink hover:bg-sunk border-transparent",
    danger: "bg-panel text-err hover:bg-err-soft border-err/30",
  }[variant];
  const s = size === "sm" ? "h-7 px-3 text-xs gap-1.5" : "h-9 px-4 text-[13.5px] gap-2";
  return <button {...p} className={`inline-flex items-center justify-center rounded-full border font-medium tracking-[-0.005em] transition-[background-color,border-color,color,transform,opacity] duration-150 disabled:pointer-events-none disabled:opacity-45 ${v} ${s} ${className}`} />;
}

export function Card({ title, action, children, className = "", pad = true }: { title?: ReactNode; action?: ReactNode; children: ReactNode; className?: string; pad?: boolean }) {
  return (
    <section className={`rounded-[14px] border border-line bg-panel ${className}`}>
      {(title || action) && (
        <header className="flex min-h-10 items-center justify-between gap-3 border-b border-line px-4 py-2">
          <h3 className="label !text-muted">{title}</h3>
          {action}
        </header>
      )}
      <div className={pad ? "p-4" : ""}>{children}</div>
    </section>
  );
}

export function Notice({ tone, title, children, action }: { tone: Exclude<Tone, "neutral" | "accent"> | "accent"; title: ReactNode; children?: ReactNode; action?: ReactNode }) {
  const word = { ok: "ok", warn: "check", err: "error", accent: "note" }[tone];
  return (
    <div className={`flex items-start gap-3 rounded-[10px] border px-3.5 py-3 ${TONES[tone]}`}>
      <Mark tone={tone} className="mt-[3px]">{word}</Mark>
      <div className="min-w-0 flex-1 text-[13px] text-ink">
        <div className="font-medium">{title}</div>
        {children && <div className="mt-0.5 text-muted">{children}</div>}
      </div>
      {action}
    </div>
  );
}

export function StatTile({ label, value, sub, tone }: { label: string; value: ReactNode; sub?: ReactNode; tone?: Tone }) {
  const color = tone === "ok" ? "text-ok" : tone === "warn" ? "text-warn" : tone === "err" ? "text-err" : "text-ink";
  return (
    <div className="brackets border border-line bg-panel px-4 py-3" style={{ ["--bk" as string]: "var(--color-line-strong)" }}>
      <div className="label">{label}</div>
      <div className={`num mt-1.5 font-display text-[28px] leading-none font-medium tracking-[-0.02em] transition-colors duration-300 ${color}`}>{typeof value === "string" || typeof value === "number" ? <DiffText text={String(value)} /> : value}</div>
      {sub && <div className="mt-1.5 text-xs text-muted">{sub}</div>}
    </div>
  );
}

/** Dotted segment bar: each step is a run of 1px-gapped cells. */
export function SegmentedProgress({ segments }: { segments: ("pending" | "running" | "done" | "warn" | "error")[] }) {
  return (
    <div className="flex gap-1.5">
      {segments.map((s, i) => (
        <div
          key={i}
          className={`h-2 flex-1 ${s === "done" ? "bg-ok" : s === "warn" ? "bg-warn" : s === "error" ? "bg-err" : s === "running" ? "animate-pulse-bar bg-accent" : "hatch border border-line"}`}
          style={s === "pending" ? undefined : { maskImage: "repeating-linear-gradient(90deg,#000 0 3px,transparent 3px 4px)" }}
        />
      ))}
    </div>
  );
}

export function Dot({ status }: { status: "draft" | "tested" | "live" }) {
  const c = status === "live" ? "bg-ok" : status === "tested" ? "bg-accent" : "border border-faint";
  return <span className={`inline-block size-1.5 shrink-0 ${c}`} title={status} />;
}

export function Empty({ title, body, action }: { title: string; body: ReactNode; action?: ReactNode }) {
  return (
    <div className="brackets flex flex-col items-center justify-center border border-dashed border-line-strong bg-panel/60 px-6 py-16 text-center">
      <h2 className="font-display text-xl font-medium tracking-[-0.01em]">{title}</h2>
      <p className="mt-1.5 max-w-md text-sm text-muted">{body}</p>
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

export function Kbd({ children }: { children: ReactNode }) {
  return <code className="rounded-[5px] border border-line bg-paper px-1 py-px font-mono text-[12px] text-ink">{children}</code>;
}

export function PageTitle({ eyebrow, title, children }: { eyebrow?: ReactNode; title: ReactNode; children?: ReactNode }) {
  return (
    <div>
      {eyebrow && <div className="label mb-1.5">{eyebrow}</div>}
      <h1 className="font-display text-[30px] leading-[1.05] font-medium tracking-[-0.025em]">{title}</h1>
      {children && <p className="mt-2 max-w-2xl text-[13.5px] text-muted">{children}</p>}
    </div>
  );
}

export function shortHash(h?: string) {
  return h ? `${h.slice(0, 8)}…${h.slice(-4)}` : "none";
}
