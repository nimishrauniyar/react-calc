"use client";

import { useParams, useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { I } from "@/components/icons";
import { GuardrailList, RequestLog, ResultsTable } from "@/components/RunViews";
import { DiffText } from "@/components/motion";
import { Badge, Button, Card, StatTile, shortHash, Mark } from "@/components/ui";
import { emptyRun, runStream, type RunState } from "@/lib/client/run";
import { postJson } from "@/lib/client/sse";
import type { Fixture } from "@/lib/replay/replay";
import { getIntegration, updateIntegration, useIntegration, type ReplayReport } from "@/lib/store/local";

const PENDING = ["GET only", "Host locked", "Token never logged", "PII masked", "Caps respected", "Records match the canonical schema"];

async function runReplay(id: string) {
  const i = getIntegration(id);
  if (!i?.sandbox?.fixtures.length || !i.manifest) return;
  const r = await postJson<{ report: ReplayReport; signature: string }>("/api/replay", { manifest: i.manifest, fixtures: i.sandbox.fixtures, expected: { users: i.sandbox.counts.users, usage: i.sandbox.counts.usage, since: i.sandbox.since } });
  updateIntegration(id, (cur) => ({ sandbox: cur.sandbox ? { ...cur.sandbox, replay: r } : cur.sandbox }));
}

export default function Sandbox() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const i = useIntegration(id);
  const [mode, setMode] = useState<"mock" | "live">("mock");
  const [token, setToken] = useState("");
  const [show, setShow] = useState(false);
  const [run, setRun] = useState<RunState>(emptyRun);
  const [replaying, setReplaying] = useState(false);
  const [replayError, setReplayError] = useState("");
  const ctrl = useRef<AbortController | null>(null);

  if (!i) return null;
  if (!i.manifest || !i.validation?.ok) {
    return <Card title="Sandbox is locked"><p className="text-muted">The manifest has validation errors. Fix them in Review first.</p><Button className="mt-3" onClick={() => router.push(`/${id}/review`)}>Go to Review</Button></Card>;
  }
  const manifest = i.manifest;
  const sb = i.sandbox;
  const fresh = run.running || run.done || run.error;
  const view = fresh
    ? { stats: run.stats, guardrails: run.guardrails, users: run.users, usage: run.usage, requests: run.requests, failure: run.failure }
    : { stats: sb?.stats, guardrails: sb?.guardrails, users: sb?.preview.users ?? [], usage: sb?.preview.usage ?? [], requests: sb?.requests ?? [], failure: sb?.failure ?? null };
  const replay = sb?.replay;
  const hashMatch = !!replay && replay.report.manifestHash === i.manifestHash;
  const approved = !!replay?.report.passed && hashMatch;
  const stale = !!sb && sb.manifestHash !== i.manifestHash;

  async function start() {
    ctrl.current = new AbortController();
    setReplayError("");
    const res = await runStream({ manifest, digest: i!.digest, mode, stage: "sandbox", token: mode === "live" ? token : undefined }, setRun, ctrl.current.signal);
    if (!res?.done || !res.stats || !res.guardrails) return;
    updateIntegration(id, {
      sandbox: {
        stage: "sandbox",
        mode,
        at: new Date().toISOString(),
        stats: res.stats,
        guardrails: res.guardrails,
        counts: res.done.counts,
        failure: res.failure,
        manifestHash: res.done.manifestHash,
        runtimeHash: res.done.runtimeHash,
        since: res.done.since,
        token: res.start?.token ?? null,
        requests: res.requests,
        preview: { users: res.users, usage: res.usage },
        fixtures: (res.fixtures ?? []) as Fixture[],
      },
      production: undefined,
    });
    if (!res.failure && res.fixtures?.length) await replayNow();
  }

  async function replayNow() {
    setReplaying(true);
    setReplayError("");
    try {
      await runReplay(id);
    } catch (e) {
      setReplayError(e instanceof Error ? e.message : String(e));
    } finally {
      setReplaying(false);
    }
  }

  const s = view.stats;
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex items-center gap-1 rounded-[10px] border border-line bg-sunk p-[3px]">
          {(["mock", "live"] as const).map((m) => (
            <button key={m} aria-pressed={mode === m} onClick={() => setMode(m)} disabled={run.running} className={`rounded-[8px] border px-3 py-1.5 text-[13px] font-medium transition-colors ${mode === m ? "border-line-strong bg-panel text-ink" : "border-transparent text-muted hover:text-ink"}`}>
              {m === "mock" ? "Mock API, no token" : "Live test token"}
            </button>
          ))}
        </div>
        {mode === "live" && (
          <div className="flex min-w-80 flex-1 items-center gap-2 rounded-[10px] border border-line-strong bg-panel px-3 transition-colors focus-within:border-accent">
            <I role="secret" size={14} className="text-faint" />
            <input type={show ? "text" : "password"} value={token} onChange={(e) => setToken(e.target.value)} placeholder={`${manifest.app} test token (memory only, never stored)`} autoComplete="off" className="h-9 flex-1 bg-transparent font-mono text-[13px] outline-none" />
            <button onClick={() => setShow(!show)} className="text-faint hover:text-ink" aria-label="toggle visibility"><I role={show ? "conceal" : "reveal"} size={14} /></button>
          </div>
        )}
        <div className="flex gap-2">
          {run.running ? (
            <Button variant="danger" onClick={() => ctrl.current?.abort()}><I role="stop" size={14} /> Stop</Button>
          ) : (
            <Button variant="primary" disabled={mode === "live" && token.length < 8} onClick={start}><I role="run" size={14} /> {sb ? "Run again" : "Run sandbox"}</Button>
          )}
        </div>
      </div>

      <div className="flex flex-wrap gap-1.5 text-[11px]">
        {["GET only", `host ${new URL(manifest.base_url).host}`, "50 records per entity", "10 calls", "20 s timeout", mode === "mock" ? "schema-built mock, 1 injected 429" : "token held in memory for this request only"].map((t) => <Badge key={t}>{t}</Badge>)}
      </div>

      {stale && !run.running && (
        <div className="flex items-center gap-3 rounded-[14px] border border-warn/30 bg-warn-soft px-4 py-3 text-[13px]">
          <Mark tone="warn">stale</Mark>
          <span className="flex-1">The manifest changed after this sandbox run. Replay the recorded fixtures against the edited manifest, or run the sandbox again.</span>
          <Button size="sm" disabled={replaying} onClick={replayNow}><I role="replay" size={13} /> Replay edited manifest</Button>
        </div>
      )}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile label="Records fetched" value={s ? s.users + s.usage : "–"} sub={s ? `${s.users} users · ${s.usage} usage` : "not run"} />
        <StatTile label="API calls" value={s?.calls ?? "–"} sub={s ? `${s.pages} pages · ${s.retries} retries` : "max 10"} />
        <StatTile label="Rate limits hit" value={s?.rate_limited ?? "–"} sub={s ? (s.rate_limited ? "backed off and recovered" : "none") : ""} tone={s?.rate_limited ? "warn" : undefined} />
        <StatTile label="Replay" value={replaying ? "…" : replay ? (replay.report.passed ? "pass" : "fail") : "–"} sub={replay ? `${replay.report.checks.filter((c) => c.passed).length}/${replay.report.checks.length} checks · ${hashMatch ? "hash match" : "stale"}` : "runs after the sandbox"} tone={replay ? (replay.report.passed && hashMatch ? "ok" : "err") : undefined} />
      </div>

      {(view.failure || run.error) && (
        <div className="flex gap-3 rounded-[14px] border border-err/30 bg-err-soft p-4">
          <Mark tone="err" className="mt-[3px]">error</Mark>
          <div>
            <div className="font-medium text-err">{view.failure?.message ?? run.error}</div>
            {view.failure?.hint && <div className="mt-0.5 text-xs text-muted">{view.failure.hint}</div>}
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_330px]">
        <div className="min-w-0 space-y-5">
          <ResultsTable users={view.users} usage={view.usage} />
          <RequestLog rows={view.requests} />
        </div>
        <div className="space-y-5">
          <GuardrailList items={view.guardrails} pending={PENDING} />
          <Card title="Replay gate" action={replay && <Badge tone={approved ? "ok" : "err"}>{approved ? "passed" : "blocked"}</Badge>} pad={false}>
            {!replay ? (
              <p className="px-4 py-3 text-xs text-muted">After a clean sandbox run, the recorded responses (PII masked) are replayed through the same runtime and checked as properties, not compared for equality. The server signs the result.</p>
            ) : (
              <ul>
                {replay.report.checks.map((c, k) => (
                  <li key={c.id} className={`row-in flex gap-2.5 px-4 py-2 ${k ? "border-t border-line" : ""}`} style={{ ["--d" as string]: `${k * 70}ms` }}>
                    <Mark tone={c.passed ? "ok" : c.required ? "err" : "warn"} className="mt-[3px] w-11">{c.passed ? "pass" : c.required ? "fail" : "info"}</Mark>
                    <div className="min-w-0">
                      <div className="text-[12.5px]">{c.label}{!c.required && <span className="text-faint"> (info)</span>}</div>
                      <div className="truncate text-[11px] text-muted">{c.detail}</div>
                    </div>
                  </li>
                ))}
                <li className="border-t border-line px-4 py-2 font-mono text-[11px] text-muted">
                  <div>manifest <DiffText text={shortHash(replay.report.manifestHash)} /> <span className={`transition-colors duration-300 ${hashMatch ? "text-ok" : "text-err"}`}><DiffText text={hashMatch ? "= current" : `≠ current ${shortHash(i.manifestHash)}`} /></span></div>
                  <div>runtime <DiffText text={shortHash(replay.report.runtimeHash)} /></div>
                  <div>signature <DiffText text={`${replay.signature.slice(0, 12)}…`} /></div>
                </li>
              </ul>
            )}
            {replayError && <div className="border-t border-line px-4 py-2 text-xs text-err">{replayError}</div>}
          </Card>
          <Button variant="accent" className="w-full" disabled={!approved} onClick={() => router.push(`/${id}/production`)}>
            <I role="approve" size={14} /> Approve for production
          </Button>
          {!approved && <p className="text-[11px] text-muted">Locked until a replay passes on the current manifest. The production route checks the signature too, so the lock is not just this button.</p>}
        </div>
      </div>
    </div>
  );
}
