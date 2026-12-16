"use client";

import { useState } from "react";
import type { Guardrail, ReqRow } from "@/lib/store/local";
import type { LogEvent, UsageEvent, User } from "@/lib/runtime/types";
import { Badge, Card, Mark } from "./ui";
import { DiffText } from "./motion";

export function GuardrailList({ items, pending }: { items?: Guardrail[]; pending: string[] }) {
  return (
    <Card title="Guardrails" action={items && <Badge tone={items.every((g) => g.passed) ? "ok" : "err"}>{items.filter((g) => g.passed).length}/{items.length}</Badge>} pad={false}>
      <ul>
        {(items ?? pending.map((label, k) => ({ id: String(k), label, passed: false, detail: "runs with the sandbox" }))).map((g, k) => (
          <li key={k} className={`flex gap-2.5 px-4 py-2 ${k ? "border-t border-line" : ""}`}>
            <Mark tone={!items ? "neutral" : g.passed ? "ok" : "err"} delay={items ? k * 90 : 0} className="mt-[3px] w-11">{!items ? "wait" : g.passed ? "pass" : "fail"}</Mark>
            <div className="min-w-0">
              <div className="text-[13px]">{g.label}</div>
              <div className="truncate text-[11px] text-muted"><DiffText text={g.detail} delay={items ? k * 90 : 0} className="max-w-full" /></div>
            </div>
          </li>
        ))}
      </ul>
    </Card>
  );
}

export function ResultsTable({ users, usage }: { users: User[]; usage: UsageEvent[] }) {
  const [tab, setTab] = useState<"users" | "usage">("users");
  return (
    <Card
      pad={false}
      title={
        <div className="flex gap-1">
          {(["users", "usage"] as const).map((t) => (
            <button key={t} aria-pressed={tab === t} onClick={() => setTab(t)} className={`rounded-md border px-2 py-0.5 font-sans text-[12px] normal-case tracking-normal ${tab === t ? "border-line-strong bg-paper text-ink" : "border-transparent text-muted hover:text-ink"}`}>
              {t === "users" ? `Users ${users.length}` : `Usage ${usage.length}`}
            </button>
          ))}
        </div>
      }
      action={<span className="text-[11px] text-faint">canonical schema · PII masked</span>}
    >
      <div className="max-h-80 overflow-auto">
        <table className="w-full text-[12px]">
          <thead className="sticky top-0 bg-panel">
            <tr className="label border-b border-line text-left">
              {(tab === "users" ? ["external_id", "email", "name", "role", "status"] : ["user_ref", "metric", "value", "timestamp"]).map((h) => <th key={h} className="px-4 py-2 font-medium">{h}</th>)}
            </tr>
          </thead>
          <tbody className="font-mono">
            {tab === "users"
              ? users.map((u, k) => (
                  <tr key={k} className="border-b border-line/60">
                    <td className="max-w-48 truncate px-4 py-1.5 text-muted">{u.external_id.replace(/^https?:\/\/[^/]+/, "")}</td>
                    <td className="px-4 py-1.5">{u.email}</td>
                    <td className="px-4 py-1.5 text-muted">{u.name ?? ""}</td>
                    <td className="px-4 py-1.5 text-muted">{u.role ?? ""}</td>
                    <td className="px-4 py-1.5"><Badge tone={u.status === "active" ? "ok" : u.status === "pending" ? "warn" : "neutral"}>{u.status}</Badge></td>
                  </tr>
                ))
              : usage.map((e, k) => (
                  <tr key={k} className="border-b border-line/60">
                    <td className="max-w-56 truncate px-4 py-1.5 text-muted">{e.user_ref.replace(/^https?:\/\/[^/]+/, "")}</td>
                    <td className="px-4 py-1.5">{e.metric}</td>
                    <td className="px-4 py-1.5 tabular-nums">{e.value}</td>
                    <td className="px-4 py-1.5 text-muted">{e.timestamp.replace("T", " ").slice(0, 16)}</td>
                  </tr>
                ))}
            {(tab === "users" ? users : usage).length === 0 && (
              <tr><td colSpan={5} className="px-4 py-6 text-center font-sans text-faint">No records yet</td></tr>
            )}
          </tbody>
        </table>
      </div>
    </Card>
  );
}

export function RequestLog({ rows }: { rows: ReqRow[] }) {
  return (
    <Card title="Request log" pad={false} action={<span className="text-[11px] text-faint">{rows.length} calls</span>}>
      <div className="max-h-72 overflow-auto font-mono text-[11.5px]">
        {rows.length === 0 && <div className="px-4 py-6 text-center font-sans text-faint">No requests yet</div>}
        {rows.map((r, k) => (
          <div key={k} className="row-in flex gap-3 border-b border-line/60 px-4 py-1.5">
            <span className="text-faint">{r.method}</span>
            <span className={`w-8 ${r.status < 300 ? "text-ok" : r.status === 429 ? "text-warn" : "text-err"}`}>{r.status}</span>
            <span className="min-w-0 flex-1 truncate">{r.path}</span>
            {r.attempt > 0 && <span className="text-warn">retry {r.attempt}</span>}
            <span className="w-14 text-right text-faint">{r.ms} ms</span>
          </div>
        ))}
      </div>
    </Card>
  );
}

export function LogPanel({ logs }: { logs: LogEvent[] }) {
  return (
    <Card title="Live log" pad={false} action={<span className="text-[11px] text-faint">JSON lines, masked</span>}>
      <div className="max-h-72 overflow-auto bg-code px-4 py-2 font-mono text-[11px] leading-relaxed">
        {logs.length === 0 && <div className="py-4 text-center font-sans text-faint">Waiting for the run</div>}
        {logs.map((l, k) => {
          const { ts, level, event, ...rest } = l;
          return (
            <div key={k} className="flex gap-2">
              <span className="text-faint">{ts.slice(11, 19)}</span>
              <span className={level === "error" ? "text-err" : level === "warn" ? "text-warn" : "text-ok"}>{level.padEnd(5)}</span>
              <span className="text-ink">{event}</span>
              <span className="min-w-0 truncate text-muted">{Object.keys(rest).length ? JSON.stringify(rest) : ""}</span>
            </div>
          );
        })}
      </div>
    </Card>
  );
}
