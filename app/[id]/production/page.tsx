"use client";

import { useParams, useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { ConfirmModal } from "@/components/ConfirmModal";
import { I } from "@/components/icons";
import { LogPanel, RequestLog } from "@/components/RunViews";
import { Badge, Button, Card, StatTile, shortHash, Mark } from "@/components/ui";
import { BRIEF, briefStatus } from "@/lib/brief";
import { emptyRun, runStream, type RunState } from "@/lib/client/run";
import { postJson } from "@/lib/client/sse";
import { downloadZip } from "@/lib/client/zip";
import { updateIntegration, useIntegration } from "@/lib/store/local";

const WHERE: Record<string, string> = {
  client: "client.ts + runtime/createClient.ts",
  auth: "runtime/auth.ts",
  users_usage: "manifest streams + createClient",
  errors: "runtime/request.ts, backoff.ts",
  pagination: "runtime/paginate.ts",
  logging: "runtime/log.ts, mask.ts",
};

export default function Production() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const i = useIntegration(id);
  const [mode, setMode] = useState<"live" | "mock">(i?.sandbox?.mode === "live" ? "live" : "mock");
  const [token, setToken] = useState("");
  const [show, setShow] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [approver, setApprover] = useState("");
  const [ack, setAck] = useState(false);
  const [run, setRun] = useState<RunState>(emptyRun);
  const [zipping, setZipping] = useState(false);
  const ctrl = useRef<AbortController | null>(null);

  if (!i) return null;
  const replay = i.sandbox?.replay;
  const unlocked = !!i.manifest && !!replay?.report.passed && replay.report.manifestHash === i.manifestHash;
  if (!unlocked || !i.manifest || !replay) {
    return (
      <Card title="Production is locked">
        <p className="text-muted">Production needs a passing replay on the current manifest. {replay && !replay.report.passed ? "The last replay failed." : replay ? "The manifest changed after the replay." : "No replay yet."}</p>
        <Button className="mt-3" onClick={() => router.push(`/${id}/sandbox`)}>Go to Sandbox</Button>
      </Card>
    );
  }
  const m = i.manifest;
  const sb = i.sandbox!;
  const host = new URL(m.base_url).host;
  const prod = i.production;
  const fresh = run.running || run.done || run.error;
  const stats = fresh ? run.stats : prod?.stats;
  const failure = fresh ? run.failure : prod?.failure ?? null;
  const requests = fresh ? run.requests : prod?.requests ?? [];
  const brief = briefStatus(m);

  async function go() {
    setConfirm(false);
    ctrl.current = new AbortController();
    const res = await runStream({ manifest: m, digest: i!.digest, mode, stage: "production", token: mode === "live" ? token : undefined, report: replay!.report, signature: replay!.signature }, setRun, ctrl.current.signal);
    if (!res?.done || !res.stats) return;
    updateIntegration(id, {
      production: {
        stage: "production",
        mode,
        at: new Date().toISOString(),
        stats: res.stats,
        guardrails: res.guardrails ?? [],
        counts: res.done.counts,
        failure: res.failure,
        manifestHash: res.done.manifestHash,
        runtimeHash: res.done.runtimeHash,
        since: res.done.since,
        token: res.start?.token ?? null,
        approver: approver.trim(),
        requests: res.requests,
        preview: { users: res.users.slice(0, 50), usage: res.usage.slice(0, 50) },
      },
    });
  }

  async function download() {
    setZipping(true);
    try {
      const b = await postJson<{ files: Record<string, string> }>("/api/codegen", { manifest: m });
      const report = { replay: replay!.report, signature: replay!.signature, sandbox: { mode: sb.mode, at: sb.at, stats: sb.stats, guardrails: sb.guardrails, counts: sb.counts }, production: prod ? { mode: prod.mode, at: prod.at, stats: prod.stats, counts: prod.counts, approver: prod.approver, failure: prod.failure } : null };
      await downloadZip(`${m.app.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-client`, { ...b.files, "sandbox-report.json": `${JSON.stringify(report, null, 2)}\n` });
    } finally {
      setZipping(false);
    }
  }

  const ran = prod ?? (run.done ? { token: run.start?.token, approver, manifestHash: run.done.manifestHash, runtimeHash: run.done.runtimeHash, mode } : null);
  const estimate = Math.max(sb.stats.calls, 1);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex items-center gap-1 rounded-[10px] border border-line bg-sunk p-[3px]">
          {(["live", "mock"] as const).map((x) => (
            <button key={x} aria-pressed={mode === x} onClick={() => setMode(x)} disabled={run.running} className={`rounded-[8px] border px-3 py-1.5 text-[13px] font-medium transition-colors ${mode === x ? "border-line-strong bg-panel text-ink" : "border-transparent text-muted hover:text-ink"}`}>{x === "live" ? "Production token" : "Dry run on mock API"}</button>
          ))}
        </div>
        {mode === "live" && (
          <div className="flex min-w-80 flex-1 items-center gap-2 rounded-[10px] border border-line-strong bg-panel px-3 transition-colors focus-within:border-accent">
            <I role="secret" size={14} className="text-faint" />
            <input type={show ? "text" : "password"} value={token} onChange={(e) => setToken(e.target.value)} placeholder="Production token (memory only, never stored)" autoComplete="off" className="h-9 flex-1 bg-transparent font-mono text-[13px] outline-none" />
            <button onClick={() => setShow(!show)} className="text-faint hover:text-ink" aria-label="toggle visibility"><I role={show ? "conceal" : "reveal"} size={14} /></button>
          </div>
        )}
        {run.running ? (
          <Button variant="danger" onClick={() => ctrl.current?.abort()}><I role="stop" size={14} /> Stop</Button>
        ) : (
          <Button variant="accent" disabled={mode === "live" && token.length < 8} onClick={() => setConfirm(true)}><I role="run" size={14} /> {prod ? "Run again" : "Run full sync"}</Button>
        )}
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        <StatTile label="Users synced" value={stats?.users ?? "–"} />
        <StatTile label="Usage events" value={stats?.usage ?? "–"} />
        <StatTile label="Errors" value={stats ? (failure ? 1 : 0) + stats.dropped : "–"} sub={stats?.dropped ? `${stats.dropped} rows dropped` : undefined} tone={stats && (failure || stats.dropped) ? "err" : undefined} />
        <StatTile label="API calls" value={stats?.calls ?? "–"} />
        <StatTile label="Retries" value={stats?.retries ?? "–"} sub={stats ? `${stats.rate_limited} rate limited` : undefined} tone={stats?.retries ? "warn" : undefined} />
        <StatTile label="Pages walked" value={stats?.pages ?? "–"} sub={stats ? `${(stats.elapsed_ms / 1000).toFixed(1)}s` : undefined} />
      </div>

      {(failure || run.error) && (
        <div className="flex gap-3 rounded-[14px] border border-err/30 bg-err-soft p-4">
          <Mark tone="err" className="mt-[3px]">error</Mark>
          <div><div className="font-medium text-err">{failure?.message ?? run.error}</div>{failure?.hint && <div className="mt-0.5 text-xs text-muted">{failure.hint}</div>}</div>
        </div>
      )}

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_330px]">
        <div className="min-w-0 space-y-5">
          <LogPanel logs={run.logs} />
          <RequestLog rows={requests} />
        </div>
        <div className="space-y-5">
          <Card title="Ran with">
            {!ran ? (
              <p className="text-xs text-muted">Filled in when the run starts.</p>
            ) : (
              <dl className="grid grid-cols-[80px_1fr] gap-y-1.5 text-[12px]">
                <dt className="text-faint">mode</dt><dd>{ran.mode === "live" ? "production token" : "dry run on mock"}</dd>
                <dt className="text-faint">token</dt><dd className="font-mono">{ran.token ?? "none"}</dd>
                <dt className="text-faint">scopes</dt><dd className="font-mono">{m.auth.scopes.join(", ") || "none listed"}</dd>
                <dt className="text-faint">approver</dt><dd>{ran.approver || "–"}</dd>
                <dt className="text-faint">manifest</dt><dd className="font-mono">{shortHash(ran.manifestHash)} {ran.manifestHash === replay.report.manifestHash ? <Badge tone="ok">= sandbox</Badge> : <Badge tone="err">≠ sandbox</Badge>}</dd>
                <dt className="text-faint">runtime</dt><dd className="font-mono">{shortHash(ran.runtimeHash)} {ran.runtimeHash === replay.report.runtimeHash ? <Badge tone="ok">= sandbox</Badge> : <Badge tone="err">≠ sandbox</Badge>}</dd>
              </dl>
            )}
          </Card>
          <Card title="Downloads">
            <ul className="mb-3 space-y-0.5 font-mono text-[12px] text-muted">
              {["client.ts", "runtime/ (12 files)", `${m.app.toLowerCase()}.manifest.json`, "sandbox-report.json", "README.md"].map((f) => <li key={f}>{f}</li>)}
            </ul>
            <Button className="w-full" disabled={zipping} onClick={download}><I role="download" size={14} /> {zipping ? "Packing…" : "Download zip"}</Button>
          </Card>
          <Card title="Brief checklist" pad={false}>
            <ul>
              {BRIEF.map((b, k) => (
                <li key={b.id} className={`flex gap-2.5 px-4 py-2 ${k ? "border-t border-line" : ""}`}>
                  <Mark tone={brief[b.id].ok ? "ok" : "err"} className="mt-[3px] w-11">{brief[b.id].ok ? "pass" : "fail"}</Mark>
                  <div className="min-w-0"><div className="text-[12.5px]">{b.label}</div><div className="truncate font-mono text-[11px] text-faint">{WHERE[b.id]}</div></div>
                </li>
              ))}
            </ul>
          </Card>
        </div>
      </div>

      <ConfirmModal open={confirm} title={`Run ${m.app} ${mode === "live" ? "in production" : "dry run"}`} confirmLabel="Start sync" disabled={!approver.trim() || !ack} onConfirm={go} onClose={() => setConfirm(false)}>
        <dl className="grid grid-cols-[110px_1fr] gap-y-2 text-[13px]">
          <dt className="text-faint">App</dt><dd>{m.app}</dd>
          <dt className="text-faint">Host</dt><dd className="font-mono">{host}</dd>
          <dt className="text-faint">Scopes</dt><dd className="font-mono text-[12px]">{m.auth.scopes.join(", ") || "none listed"}</dd>
          <dt className="text-faint">Estimated calls</dt><dd>at least {estimate} (the sandbox needed {sb.stats.calls}), capped at 300</dd>
          <dt className="text-faint">Methods</dt><dd><Mark tone="ok">get only</Mark></dd>
        </dl>
        <label className="mt-4 block text-xs font-medium text-muted">Approver</label>
        <input value={approver} onChange={(e) => setApprover(e.target.value)} placeholder="Your name" className="mt-1 h-9 w-full rounded-[10px] border border-line-strong px-3 text-[13px] outline-none focus:border-accent" />
        <label className="mt-3 flex items-start gap-2 text-[12px] text-muted">
          <input type="checkbox" checked={ack} onChange={(e) => setAck(e.target.checked)} className="mt-0.5 accent-[var(--color-accent)]" />
          I approve a read-only sync of {m.app} with the manifest that passed the replay ({shortHash(i.manifestHash)}).
        </label>
        {mode === "live" && <p className="mt-3 text-[11px] text-faint">The token goes to this app&apos;s server for this request only. It is never stored or sent to the model.</p>}
      </ConfirmModal>
    </div>
  );
}
