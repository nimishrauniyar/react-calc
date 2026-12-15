"use client";

import { useParams, useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { CodeViewer } from "@/components/CodeViewer";
import { EvidencePanel, type Section } from "@/components/EvidencePanel";
import { I } from "@/components/icons";
import { MappingTable } from "@/components/MappingTable";
import { Badge, Button, Card, Mark } from "@/components/ui";
import { BRIEF, briefStatus } from "@/lib/brief";
import { postJson } from "@/lib/client/sse";
import { downloadZip } from "@/lib/client/zip";
import type { Manifest } from "@/lib/runtime/types";
import { updateIntegration, useIntegration } from "@/lib/store/local";
import type { Confidence, Validation } from "@/lib/types";

type BundleRes = { files: Record<string, string>; manifestHash: string; runtimeHash: string; manifestFile: string };

function sectionsFor(m: Manifest, json: string): { starts: { line: number; s: Section }[] } {
  const lines = json.split("\n");
  const starts: { line: number; s: Section }[] = [];
  const find = (re: RegExp, from = 0) => lines.findIndex((l, i) => i >= from && re.test(l));
  const a = find(/^ {2}"auth": \{/);
  if (a >= 0) starts.push({ line: a, s: { key: "auth", title: `Auth: ${m.auth.type}`, kind: "auth", evidence: m.auth.evidence, note: m.auth.scopes.length ? `Scopes: ${m.auth.scopes.join(", ")}` : undefined } });
  const r = find(/^ {2}"rate_limit": \{/);
  if (r >= 0) starts.push({ line: r, s: { key: "rate", title: `Rate limit: retry on ${m.rate_limit.on_status}`, kind: "rate_limit", evidence: m.rate_limit.evidence, note: `Up to ${m.rate_limit.max_retries} retries with exponential backoff, honouring ${m.rate_limit.retry_after_header ?? "Retry-After"}.` } });
  const b = find(/^ {2}"bootstrap": \[/);
  m.bootstrap.forEach((x) => {
    const l = find(new RegExp(`^ {6}"id": "${x.id}"`), b);
    if (l >= 0) starts.push({ line: l - 1, s: { key: `b:${x.id}`, title: `Bootstrap: ${x.id}`, kind: "bootstrap", evidence: x.evidence, request: x.request, note: `Extracts ${x.extract.map((e) => e.name).join(", ")}.` } });
  });
  const st = find(/^ {2}"streams": \[/);
  m.streams.forEach((x) => {
    const l = find(new RegExp(`^ {6}"id": "${x.id}"`), st);
    if (l >= 0) starts.push({ line: l - 1, s: { key: `s:${x.id}`, title: `${x.entity === "users" ? "Users" : "Usage"} stream: ${x.id}`, kind: x.entity, evidence: x.evidence, request: x.request, confidence: x.confidence, note: x.note } });
  });
  const g = find(/^ {2}"gaps": \[/);
  if (g >= 0) starts.push({ line: g, s: { key: "gaps", title: "Gaps", kind: "gaps", evidence: [], note: m.gaps.map((x) => `${x.field}: ${x.reason}`).join(" ") || "No gaps." } });
  return { starts: starts.sort((x, y) => x.line - y.line) };
}

export default function Review() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const i = useIntegration(id);
  const [bundle, setBundle] = useState<BundleRes | null>(null);
  const [tab, setTab] = useState("manifest");
  const [line, setLine] = useState<number | undefined>();
  const [saving, setSaving] = useState(false);
  const [rawEdit, setRawEdit] = useState<string | null>(null);
  const [rawError, setRawError] = useState("");
  const [metricEdit, setMetricEdit] = useState<string | null>(null);

  const m = i?.manifest ?? null;
  const valid = !!i?.validation?.ok;
  useEffect(() => {
    if (!m || !valid) return setBundle(null);
    let live = true;
    postJson<BundleRes>("/api/codegen", { manifest: m }).then((b) => live && setBundle(b)).catch(() => live && setBundle(null));
    return () => {
      live = false;
    };
  }, [m, valid, i?.manifestHash]);

  const manifestJson = useMemo(() => (m ? JSON.stringify(m, null, 2) : i?.generation?.raw ?? ""), [m, i?.generation?.raw]);
  const sections = useMemo(() => (m ? sectionsFor(m, manifestJson).starts : []), [m, manifestJson]);
  const current = line === undefined ? undefined : [...sections].reverse().find((s) => s.line <= line)?.s;

  if (!i) return null;
  const status = briefStatus(m);
  const accepted = new Set(i.acceptedGaps ?? []);

  async function save(next: Manifest | unknown) {
    setSaving(true);
    try {
      const r = await postJson<{ ok: boolean; validation: Validation; confidence: Confidence; manifestHash?: string }>("/api/validate", { manifest: next, digest: i!.digest, docsText: i!.docsText ?? "", rejections: i!.generation?.rejections ?? 0 });
      updateIntegration(id, { manifest: next as Manifest, validation: r.validation, confidence: r.confidence, manifestHash: r.manifestHash, production: undefined });
      return r.ok;
    } finally {
      setSaving(false);
    }
  }

  const files: Record<string, string> = bundle?.files ?? (m ? { "manifest.json": manifestJson } : {});
  const runtimeFiles = Object.keys(files).filter((f) => f.startsWith("runtime/"));
  const code = tab === "manifest" ? manifestJson : files[tab] ?? "";
  const lang = tab.endsWith(".md") ? "md" : tab === "manifest" || tab.endsWith(".json") ? "json" : "ts";
  const marks = new Set(tab === "manifest" ? sections.map((s) => s.line) : []);
  const usage = m?.streams.find((s) => s.entity === "usage");
  const metricIdx = usage?.map.findIndex((f) => f.field === "metric") ?? -1;
  const conf = i.confidence;
  const v = i.validation;

  return (
    <div className="grid grid-cols-1 gap-5 xl:grid-cols-[230px_minmax(0,1fr)_340px]">
      <div className="space-y-4">
        <Card title="Brief coverage" pad={false}>
          <ul>
            {BRIEF.map((b, idx) => {
              const s = status[b.id];
              const gaps = b.id === "users_usage" ? (m?.gaps.filter((g) => !accepted.has(g.field)).length ?? 0) : s.gaps;
              return (
                <li key={b.id} className={`flex items-start gap-2 px-3.5 py-2 ${idx ? "border-t border-line" : ""}`}>
                  <Mark tone={!s.ok ? "err" : gaps ? "warn" : "ok"} className="mt-[4px]" />
                  <div className="min-w-0">
                    <div className="text-[13px] font-medium">{b.label}</div>
                    <div className="truncate text-[11px] text-muted">{gaps ? `${gaps} gap${gaps > 1 ? "s" : ""} · ` : ""}{s.note}</div>
                  </div>
                </li>
              );
            })}
          </ul>
        </Card>

        {conf && (
          <Card title="Confidence" action={<Badge tone={conf.label === "high" ? "ok" : conf.label === "medium" ? "warn" : "err"}>{conf.label}</Badge>}>
            <div className="num font-display text-[40px] leading-none font-medium tracking-[-0.03em]">{conf.score}<span className="font-sans text-base text-faint">/100</span></div>
            <div className="mt-3 flex gap-[3px]">{Array.from({ length: 20 }, (_, k) => <span key={k} className={`h-3 flex-1 ${k < Math.round(conf.score / 5) ? (conf.label === "high" ? "bg-ok" : conf.label === "medium" ? "bg-warn" : "bg-err") : "bg-sunk"}`} />)}</div>
            <p className="mt-1 text-[11px] text-faint">Computed from validator facts. The model&apos;s own confidence is not used.</p>
            <ul className="mt-2.5 space-y-1 text-[11px] text-muted">{conf.reasons.map((r) => <li key={r} className="flex gap-1.5"><span className="text-faint">·</span>{r.replace(/^[-+]?\d+:\s*/, "")}</li>)}</ul>
          </Card>
        )}
      </div>

      <div className="min-w-0 space-y-4">
        <div className="flex justify-end">
          <div className="flex shrink-0 gap-1.5">
            <Button size="sm" onClick={() => { updateIntegration(id, { generation: undefined }); router.push(`/${id}/generate`); }}><I role="regenerate" size={13} /> Regenerate</Button>
            <Button size="sm" disabled={!bundle} onClick={() => bundle && downloadZip(`${(m?.app ?? "api").toLowerCase()}-client`, bundle.files)}><I role="download" size={13} /> Download</Button>
            <Button size="sm" variant="primary" disabled={!valid} onClick={() => router.push(`/${id}/sandbox`)}>Run in sandbox <I role="next" size={13} /></Button>
          </div>
        </div>

        <Card
          pad={false}
          title={
            <div className="-my-1 flex min-w-0 items-center gap-1 normal-case tracking-normal">
              {["client.ts", "manifest", "README.md"].filter((t) => t === "manifest" || files[t]).map((t) => (
                <button key={t} onClick={() => { setTab(t); setLine(undefined); }} className={`rounded-[8px] border px-2.5 py-1 font-mono text-[12px] transition-colors ${tab === t ? "border-line-strong bg-panel text-ink" : "border-transparent text-muted hover:bg-sunk hover:text-ink"}`}>
                  {t === "manifest" ? bundle?.manifestFile ?? "manifest.json" : t}
                </button>
              ))}
              {runtimeFiles.length > 0 && (
                <select value={tab.startsWith("runtime/") ? tab : ""} onChange={(e) => e.target.value && setTab(e.target.value)} className={`rounded-[8px] border px-2 py-1 font-mono text-[12px] ${tab.startsWith("runtime/") ? "border-line-strong bg-panel text-ink" : "border-transparent bg-transparent text-muted"}`}>
                  <option value="">runtime/ · {runtimeFiles.length} files</option>
                  {runtimeFiles.map((f) => <option key={f} value={f}>{f}</option>)}
                </select>
              )}
            </div>
          }
          action={
            tab === "manifest" &&
            (rawEdit === null ? (
              <Button size="sm" variant="ghost" onClick={() => { setRawEdit(manifestJson); setRawError(""); }}><I role="editJson" size={12} /> Edit JSON</Button>
            ) : (
              <div className="flex gap-1.5">
                <Button size="sm" variant="ghost" onClick={() => setRawEdit(null)}>Cancel</Button>
                <Button
                  size="sm"
                  variant="primary"
                  disabled={saving}
                  onClick={async () => {
                    try {
                      const parsed = JSON.parse(rawEdit);
                      await save(parsed);
                      setRawEdit(null);
                    } catch (e) {
                      setRawError(e instanceof Error ? e.message : String(e));
                    }
                  }}
                >
                  {saving ? "Validating…" : "Save and revalidate"}
                </Button>
              </div>
            ))
          }
          className="overflow-hidden"
        >
          {tab === "manifest" && rawEdit !== null ? (
            <div>
              <textarea value={rawEdit} onChange={(e) => setRawEdit(e.target.value)} spellCheck={false} className="h-[520px] w-full resize-none bg-code p-4 font-mono text-[12px] leading-[1.65] outline-none" />
              {rawError && <div className="border-t border-line px-4 py-2 text-xs text-err">{rawError}</div>}
            </div>
          ) : (
            <div className="max-h-[560px] overflow-auto">
              <CodeViewer code={code} lang={lang as "ts" | "json" | "md"} selected={tab === "manifest" ? line : undefined} onLine={tab === "manifest" ? setLine : undefined} marks={marks} />
            </div>
          )}
        </Card>

        {m && valid && <MappingTable manifest={m} saving={saving} onSave={(next) => save(next)} />}
      </div>

      <div className="space-y-4">
        {v && !v.ok && (
          <Card title={<span className="text-err">{v.errors.length} validation errors</span>}>
            <ul className="max-h-64 space-y-1.5 overflow-auto text-[12px]">
              {v.errors.map((e, k) => <li key={k}><span className="font-mono text-faint">{e.path}</span> <span className="text-ink">{e.message}</span></li>)}
            </ul>
            <p className="mt-3 text-[11px] text-muted">Edit the JSON and save, or regenerate. The sandbox stays locked until this is clean.</p>
          </Card>
        )}
        <EvidencePanel section={current} docsText={i.docsText ?? ""} docsUrl={m?.docs_source ?? (i.source.kind === "url" ? i.source.url : "")} />
        {m && (
          <Card title="Gaps" action={<span className="label num">{m.gaps.length}</span>}>
            {m.gaps.length === 0 && <p className="text-xs text-muted">None. Every canonical field is mapped.</p>}
            <div className="space-y-3">
              {m.gaps.map((g) => (
                <div key={g.field} className="rounded-[10px] border border-line p-3">
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-[12px] font-semibold">{g.field}</span>
                    {accepted.has(g.field) ? <Mark tone="ok">accepted</Mark> : <Mark tone="warn">gap</Mark>}
                  </div>
                  <p className="mt-1 text-xs text-muted">{g.reason}</p>
                  <p className="mt-1 text-xs"><span className="text-faint">Suggestion:</span> {g.suggestion}</p>
                  {metricEdit !== null && usage && metricIdx >= 0 && g === m.gaps[0] ? (
                    <div className="mt-2 flex gap-1.5">
                      <input value={metricEdit} onChange={(e) => setMetricEdit(e.target.value)} className="h-7 flex-1 rounded border border-line-strong px-2 font-mono text-xs outline-none focus:border-accent" />
                      <Button size="sm" variant="primary" disabled={!metricEdit.trim() || saving} onClick={async () => {
                        const next = structuredClone(m);
                        const s = next.streams.find((x) => x.id === usage.id)!;
                        s.map[metricIdx] = { field: "metric", const: metricEdit.trim() };
                        await save(next);
                        setMetricEdit(null);
                      }}>Save</Button>
                    </div>
                  ) : (
                    <div className="mt-2 flex gap-1.5">
                      {!accepted.has(g.field) && <Button size="sm" onClick={() => updateIntegration(id, { acceptedGaps: [...accepted, g.field] })}>Accept</Button>}
                      {usage && metricIdx >= 0 && g === m.gaps[0] && <Button size="sm" variant="ghost" onClick={() => setMetricEdit(usage.map[metricIdx].const ?? "")}>Change metric</Button>}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </Card>
        )}
        {v && v.ok && v.warnings.length > 0 && (
          <Card title="Warnings">
            <ul className="space-y-1 text-[12px] text-muted">{v.warnings.map((w, k) => <li key={k}><span className="font-mono text-faint">{w.path}</span> {w.message}</li>)}</ul>
          </Card>
        )}
      </div>
    </div>
  );
}
