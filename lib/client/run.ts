"use client";

import type { Fixture } from "../replay/replay";
import type { LogEvent, Manifest, Stats, UsageEvent, User } from "../runtime/types";
import type { SpecDigest } from "../types";
import type { Failure, Guardrail, ReqRow } from "../store/local";
import { streamEvents } from "./sse";

export type RunState = {
  running: boolean;
  logs: LogEvent[];
  requests: ReqRow[];
  users: User[];
  usage: UsageEvent[];
  stats?: Stats;
  guardrails?: Guardrail[];
  failure: Failure;
  fixtures?: Fixture[];
  done?: { manifestHash: string; runtimeHash: string; since: string; counts: { users: number; usage: number } };
  start?: { token: string | null; since: string };
  error?: string;
};

export const emptyRun = (): RunState => ({ running: false, logs: [], requests: [], users: [], usage: [], failure: null });

type Ev =
  | { type: "start"; token: string | null; since: string }
  | { type: "log"; log: LogEvent }
  | { type: "request"; req: ReqRow }
  | { type: "record"; entity: "users" | "usage"; row: User | UsageEvent }
  | { type: "stats"; stats: Stats }
  | { type: "failure"; message: string; hint?: string; status?: number }
  | { type: "done"; stats: Stats; guardrails: Guardrail[]; failure: Failure; fixtures?: Fixture[]; counts: { users: number; usage: number }; manifestHash: string; runtimeHash: string; since: string }
  | { type: "error"; message: string };

export async function runStream(
  body: { manifest: Manifest; digest?: SpecDigest; mode: "mock" | "live"; stage: "sandbox" | "production"; token?: string; report?: unknown; signature?: string },
  set: (f: (s: RunState) => RunState) => void,
  signal: AbortSignal,
): Promise<RunState | null> {
  let cur: RunState = { ...emptyRun(), running: true };
  set(() => cur);
  let pending: ((s: RunState) => RunState)[] = [];
  let raf = 0;
  const flush = () => {
    raf = 0;
    const fs = pending;
    pending = [];
    set((s) => fs.reduce((acc, f) => f(acc), s));
  };
  const queue = (f: (s: RunState) => RunState) => {
    cur = f(cur);
    pending.push(f);
    if (!raf) raf = requestAnimationFrame(flush);
  };
  try {
    await streamEvents<Ev>(
      "/api/run",
      body,
      (e) => {
        if (e.type === "start") queue((s) => ({ ...s, start: { token: e.token, since: e.since } }));
        else if (e.type === "log") queue((s) => ({ ...s, logs: [...s.logs, e.log].slice(-400) }));
        else if (e.type === "request") queue((s) => ({ ...s, requests: [...s.requests, e.req] }));
        else if (e.type === "record") queue((s) => (e.entity === "users" ? { ...s, users: [...s.users, e.row as User] } : { ...s, usage: [...s.usage, e.row as UsageEvent] }));
        else if (e.type === "stats") queue((s) => ({ ...s, stats: e.stats }));
        else if (e.type === "failure") queue((s) => ({ ...s, failure: { message: e.message, hint: e.hint, status: e.status } }));
        else if (e.type === "error") queue((s) => ({ ...s, error: e.message }));
        else if (e.type === "done")
          queue((s) => ({ ...s, running: false, stats: e.stats, guardrails: e.guardrails, failure: e.failure, fixtures: e.fixtures, done: { manifestHash: e.manifestHash, runtimeHash: e.runtimeHash, since: e.since, counts: e.counts } }));
      },
      signal,
    );
  } catch (err) {
    queue((s) => ({ ...s, error: signal.aborted ? "Cancelled" : err instanceof Error ? err.message : String(err) }));
  } finally {
    if (raf) cancelAnimationFrame(raf);
    flush();
    set((s) => ({ ...s, running: false }));
  }
  return cur.done ? { ...cur, running: false } : null;
}
