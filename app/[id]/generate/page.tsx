"use client";

import { useParams, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { I } from "@/components/icons";
import { ModelKeysCard } from "@/components/ModelKeys";
import { verifiedKeys } from "@/lib/client/keys";
import { Mark, Badge, Button, Card, SegmentedProgress } from "@/components/ui";
import { streamEvents } from "@/lib/client/sse";
import { getIntegration, updateIntegration, useIntegration, type Integration } from "@/lib/store/local";
import type { GenerateEvent, Step, StepId } from "@/lib/types";

const ORDER: { id: StepId; label: string }[] = [
  { id: "fetch_docs", label: "Fetch docs" },
  { id: "shortlist", label: "Shortlist endpoints" },
  { id: "draft_manifest", label: "Draft manifest" },
  { id: "detect_auth", label: "Detect auth" },
  { id: "find_users", label: "Find users" },
  { id: "find_usage", label: "Find usage" },
  { id: "validate", label: "Validate against docs" },
  { id: "bundle", label: "Bundle client" },
];

const blankSteps = (): Step[] => ORDER.map((o) => ({ id: o.id, status: "pending" }));
const running = new Map<string, AbortController>();

function startGeneration(id: string, onRaw: (t: string | null) => void) {
  const i = getIntegration(id);
  if (!i || running.has(id)) return;
  const source = i.source.kind === "spec" ? (i.source.specText ? { kind: "spec" as const, name: i.source.name, specText: i.source.specText } : null) : i.source;
  if (!source) {
    updateIntegration(id, { generation: { steps: blankSteps(), attempts: 0, rejections: 0, startedAt: new Date().toISOString(), finishedAt: new Date().toISOString(), error: { message: "The uploaded spec is no longer stored (browser storage was full).", hint: "Upload the file again from Source." } } });
    return;
  }
  const keys = verifiedKeys();
  if (!keys.gemini && !keys.groq && !i.fixture) {
    updateIntegration(id, { generation: { steps: blankSteps(), attempts: 0, rejections: 0, startedAt: new Date().toISOString(), finishedAt: new Date().toISOString(), error: { message: "No model key in this tab.", hint: "Keys live in memory only, so a reload clears them. Add one below and regenerate.", key: true } } });
    return;
  }
  const ctrl = new AbortController();
  running.set(id, ctrl);
  const startedAt = new Date().toISOString();
  updateIntegration(id, { generation: { steps: blankSteps(), attempts: 0, rejections: 0, startedAt }, manifest: undefined, validation: undefined, confidence: undefined, sandbox: undefined, production: undefined, manifestHash: undefined });
  let raw = "";
  const patchGen = (p: Partial<NonNullable<Integration["generation"]>>) => updateIntegration(id, (cur) => ({ generation: { ...cur.generation!, ...p } }));
  streamEvents<GenerateEvent>(
    "/api/generate",
    { source, options: i.options, keys, fixture: !keys.gemini && !keys.groq && !!i.fixture },
    (e) => {
      if (e.type === "step") updateIntegration(id, (cur) => ({ generation: { ...cur.generation!, steps: cur.generation!.steps.map((s) => (s.id === e.step.id ? e.step : s)) } }));
      else if (e.type === "provider") patchGen({ provider: e.name, model: e.model, providerNote: e.reason ? `switched after: ${e.reason}` : undefined });
      else if (e.type === "attempt") patchGen({ attempts: e.n });
      else if (e.type === "reset") onRaw((raw = ""));
      else if (e.type === "delta") onRaw((raw += e.text));
      else if (e.type === "docs") patchGen({ docs: e.docs });
      else if (e.type === "error") patchGen({ error: { message: e.message, hint: e.hint, key: /model key|key was rejected|out of quota/i.test(e.message) }, finishedAt: new Date().toISOString() });
      else if (e.type === "result") {
        updateIntegration(id, (cur) => ({
          app: e.manifest?.app || cur.app,
          manifest: e.manifest,
          validation: e.validation,
          confidence: e.confidence,
          digest: e.digest,
          docsText: e.docsText,
          manifestHash: e.manifestHash,
          runtimeHash: e.runtimeHash,
          generation: { ...cur.generation!, attempts: e.attempts, rejections: e.rejections, finishedAt: new Date().toISOString(), raw: e.raw },
        }));
      }
    },
    ctrl.signal,
  )
    .catch((err) => {
      const cancelled = ctrl.signal.aborted;
      patchGen({ error: { message: cancelled ? "Cancelled." : err instanceof Error ? err.message : String(err), hint: cancelled ? undefined : "Regenerate, or upload the OpenAPI file." }, finishedAt: new Date().toISOString() });
    })
    .finally(() => running.delete(id));
}

function StepIcon({ s }: { s: Step["status"] }) {
  if (s === "running") return <span className="flex w-11 items-center gap-1.5 font-mono text-[10.5px] tracking-[0.08em] text-accent uppercase"><span className="block size-2.5 animate-spin rounded-full border border-accent border-t-transparent" />run</span>;
  const tone = s === "done" ? "ok" : s === "warn" ? "warn" : s === "error" ? "err" : "neutral";
  return <Mark tone={tone} className="w-11">{s === "done" ? "done" : s === "warn" ? "warn" : s === "error" ? "fail" : "wait"}</Mark>;
}

export default function Generate() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const i = useIntegration(id);
  const [raw, setRaw] = useState<string | null>(null);
  const [now, setNow] = useState(Date.now());
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    const cur = getIntegration(id);
    if (cur && !cur.generation) startGeneration(id, setRaw);
  }, [id]);

  const g = i?.generation;
  const live = !!g && !g.finishedAt;
  useEffect(() => {
    if (!live) return;
    const t = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(t);
  }, [live]);

  const ok = !!i?.manifest && !!i.validation?.ok;
  useEffect(() => {
    if (g?.finishedAt && ok && raw !== null) {
      const t = setTimeout(() => router.push(`/${id}/review`), 1400);
      return () => clearTimeout(t);
    }
  }, [g?.finishedAt, ok, id, router, raw]);

  if (!i) return null;
  const steps = g?.steps ?? blankSteps();
  const elapsed = g ? ((g.finishedAt ? Date.parse(g.finishedAt) : now) - Date.parse(g.startedAt)) / 1000 : 0;
  const shown = raw ?? (i.manifest ? JSON.stringify(i.manifest, null, 2) : g?.raw ?? "");

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
      <div className="space-y-4">
        <Card>
          <div className="mb-3 flex items-center justify-between text-xs text-muted">
            <span className="flex items-center gap-1.5"><I role="elapsed" size={13} />{elapsed.toFixed(1)}s</span>
            <span>attempt <span className="font-mono text-ink">{g?.attempts || 1} / 3</span></span>
            <span>model <span className="font-mono text-ink">{g?.provider ? `${g.provider} · ${g.model}` : "…"}</span></span>
          </div>
          <SegmentedProgress segments={steps.map((s) => s.status)} />
          {g?.providerNote && <div className="mt-2 text-xs text-warn">Fallback: {g.providerNote}</div>}
        </Card>

        <Card pad={false}>
          <ol>
            {ORDER.map((o, idx) => {
              const s = steps.find((x) => x.id === o.id)!;
              return (
                <li key={o.id} className={`flex gap-3 px-4 py-3 ${idx ? "border-t border-line" : ""}`}>
                  <div className="pt-0.5"><StepIcon s={s.status} /></div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className={`font-medium ${s.status === "pending" ? "text-faint" : ""}`}>{o.label}</span>
                      <span className="font-mono text-[11px] text-faint">{s.ms !== undefined ? `${(s.ms / 1000).toFixed(1)}s` : s.status === "running" ? "running" : ""}</span>
                    </div>
                    {s.finding && <div className={`mt-0.5 text-xs ${s.status === "error" ? "text-err" : s.status === "warn" ? "text-warn" : "text-muted"}`}>{s.finding}</div>}
                  </div>
                </li>
              );
            })}
          </ol>
        </Card>

        {g?.docs && (
          <Card title="Source">
            <div className="space-y-1 text-xs">
              <div className="font-mono text-ink">{g.docs.sourceUrl}</div>
              {g.docs.shortlist.length > 0 && <div className="flex flex-wrap gap-1 pt-1">{g.docs.shortlist.map((p) => <Badge key={p} mono>{p}</Badge>)}</div>}
            </div>
          </Card>
        )}

        {g?.error && (
          <div className="flex gap-3 rounded-[14px] border border-err/30 bg-err-soft p-4">
            <Mark tone="err" className="mt-[3px]">error</Mark>
            <div className="flex-1">
              <div className="font-medium text-err">{g.error.message}</div>
              {g.error.hint && <div className="mt-0.5 text-xs text-muted">{g.error.hint}</div>}
              <div className="mt-3 flex gap-2">
                <Button size="sm" variant="ghost" onClick={() => router.push("/new")}>Change source</Button>
              </div>
            </div>
          </div>
        )}

        {g?.error?.key && !live && <ModelKeysCard />}

        <div className="flex justify-between">
          {live ? (
            <Button variant="danger" onClick={() => running.get(id)?.abort()}><I role="stop" size={14} /> Cancel</Button>
          ) : (
            <Button onClick={() => { updateIntegration(id, { generation: undefined }); startGeneration(id, setRaw); }}><I role="regenerate" size={14} /> Regenerate</Button>
          )}
          {g?.finishedAt && i.manifest && (
            <Button variant="primary" onClick={() => router.push(`/${id}/review`)}>
              {ok ? "Review" : "Review and fix"} <I role="next" size={14} />
            </Button>
          )}
        </div>
      </div>

      <Card title="Manifest" action={<span className="font-mono text-[11px] text-faint">{shown.length.toLocaleString()} chars{live ? " · streaming" : ""}</span>} pad={false} className="flex max-h-[calc(100vh-120px)] flex-col">
        <pre className="min-h-[420px] flex-1 overflow-auto bg-code p-4 font-mono text-[12px] leading-relaxed text-ink/90">
          {shown || <span className="text-faint">The manifest appears here as the model writes it.</span>}
          {live && <span className="ml-0.5 inline-block h-3.5 w-1.5 animate-pulse bg-accent align-middle" />}
        </pre>
      </Card>
    </div>
  );
}
