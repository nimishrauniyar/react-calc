"use client";

import NextLink from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import YAML from "yaml";
import { I } from "@/components/icons";
import { ModelKeysCard } from "@/components/ModelKeys";
import { Badge, Button, Card, Mark, Checkbox, PageTitle } from "@/components/ui";
import { BRIEF } from "@/lib/brief";
import { hasVerifiedKey, useModelKeys } from "@/lib/client/keys";
import { postJson } from "@/lib/client/sse";
import { trimSpec } from "@/lib/ingest/sniff";
import { createIntegration } from "@/lib/store/local";

const DEMO = "https://developer.calendly.com/api-docs/4b402d5ab3edd-calendly-developer";
type Detect = { kind: "openapi" | "html"; finalUrl: string; specUrl?: string; trail: { check: string; result: string }[] };

export default function NewIntegration() {
  const router = useRouter();
  const [url, setUrl] = useState(DEMO);
  const [detect, setDetect] = useState<{ state: "idle" | "checking" | "done" | "error"; data?: Detect; error?: string }>({ state: "idle" });
  const [upload, setUpload] = useState<{ name: string; specText: string; title: string; ops: number; kb: number } | null>(null);
  const [uploadError, setUploadError] = useState("");
  const [options, setOptions] = useState<string[]>(BRIEF.map((b) => b.id));
  const [showTrail, setShowTrail] = useState(false);
  const [fixture, setFixture] = useState(false);
  const keys = useModelKeys();
  const seq = useRef(0);

  useEffect(() => {
    if (upload) return;
    const u = url.trim();
    if (!/^https:\/\/[^\s/]+\.[^\s]+/.test(u)) {
      setDetect({ state: "idle" });
      return;
    }
    const n = ++seq.current;
    setDetect({ state: "checking" });
    const t = setTimeout(async () => {
      try {
        const data = await postJson<Detect>("/api/detect", { url: u });
        if (n === seq.current) setDetect({ state: "done", data });
      } catch (e) {
        if (n === seq.current) setDetect({ state: "error", error: e instanceof Error ? e.message : String(e) });
      }
    }, 600);
    return () => clearTimeout(t);
  }, [url, upload]);

  async function onFile(f: File) {
    setUploadError("");
    if (f.size > 10 * 1024 * 1024) return setUploadError("File is over 10 MB.");
    try {
      const text = await f.text();
      const raw = text.trimStart().startsWith("{") ? JSON.parse(text) : YAML.parse(text, { maxAliasCount: -1 });
      if (!raw?.openapi && !raw?.swagger) throw new Error("This is not an OpenAPI or Swagger document.");
      const specText = JSON.stringify(trimSpec(raw));
      if (specText.length > 4_000_000) throw new Error("Even after dropping non-GET operations and examples, the spec is over 4 MB.");
      setUpload({ name: f.name, specText, title: raw.info?.title ?? f.name, ops: Object.values(raw.paths ?? {}).filter((p: any) => p?.get).length, kb: Math.round(specText.length / 1024) });
    } catch (e) {
      setUploadError(e instanceof Error ? e.message : String(e));
    }
  }

  const ready = upload || (detect.state === "done" && detect.data);
  const canFixture = !upload && /calendly\.com/i.test(url);
  const keyed = hasVerifiedKey(keys);
  const canGenerate = !!ready && options.length > 0 && (keyed || (canFixture && fixture));
  function start() {
    const appName = upload ? upload.title : detect.data?.specUrl ? new URL(detect.data.finalUrl).hostname.replace(/^(developer|docs|api|www)\./, "").split(".")[0] : new URL(url).hostname;
    const i = createIntegration({
      app: appName.charAt(0).toUpperCase() + appName.slice(1),
      source: upload ? { kind: "spec", name: upload.name, specText: upload.specText } : { kind: "url", url: url.trim() },
      options,
      fixture: canFixture && fixture && !hasVerifiedKey(keys),
    });
    router.push(`/${i.id}/generate`);
  }

  return (
    <div className="mx-auto grid max-w-6xl grid-cols-1 gap-6 px-4 py-8 sm:px-8 lg:grid-cols-[minmax(0,1fr)_300px]">
      <div className="space-y-5">
        <PageTitle eyebrow="S1 · Source" title="New integration">Point it at API documentation. You get a read-only client that has been validated against the docs and tested before it ships.</PageTitle>

        <Card title="Source">
          <label className="text-[13px] font-medium">API documentation URL</label>
          <div className="mt-1.5 flex items-center gap-2 rounded-[10px] border border-line-strong bg-panel px-3 transition-colors focus-within:border-accent">
            <I role="docsUrl" size={15} className="text-faint" />
            <input
              value={upload ? "" : url}
              disabled={!!upload}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="https://developer.example.com/docs"
              className="h-10 flex-1 bg-transparent font-mono text-[13px] outline-none disabled:opacity-40"
            />
            {!upload && detect.state === "checking" && <Badge>checking…</Badge>}
            {!upload && detect.state === "done" && detect.data?.kind === "openapi" && <Mark tone="ok">openapi found</Mark>}
            {!upload && detect.state === "done" && detect.data?.kind === "html" && <Badge tone="warn">HTML docs</Badge>}
            {!upload && detect.state === "error" && <Badge tone="err">unreadable</Badge>}
          </div>
          {!upload && detect.state === "done" && detect.data && (
            <div className="mt-2 text-xs text-muted">
              {detect.data.kind === "openapi" ? (
                <>Spec: <span className="font-mono text-ink">{detect.data.specUrl}</span></>
              ) : (
                <>No machine-readable spec found. The docs pages will be crawled (best effort); field paths cannot be checked against a schema.</>
              )}{" "}
              <button className="text-accent hover:underline" onClick={() => setShowTrail(!showTrail)}>{showTrail ? "hide" : "how it was found"}</button>
              {showTrail && (
                <ol className="mt-2 space-y-1 rounded-[10px] border border-line bg-paper p-2.5 font-mono text-[11px]">
                  {detect.data.trail.map((t, i) => (
                    <li key={i} className="flex gap-2"><span className="text-faint">{i + 1}.</span><span className="min-w-0 flex-1 truncate">{t.check}</span><span className={/rejected|not found|HTTP [45]/.test(t.result) ? "text-warn" : "text-ok"}>{t.result}</span></li>
                  ))}
                </ol>
              )}
            </div>
          )}
          {!upload && detect.state === "error" && (
            <div className="mt-2 flex items-center gap-2 text-xs text-err"><Mark tone="err">error</Mark>{detect.error}. Upload the OpenAPI file instead.</div>
          )}

          <div className="label my-4 flex items-center gap-3"><span className="guide flex-1" />or<span className="guide flex-1" /></div>

          <label className="flex cursor-pointer items-center gap-3 rounded-[10px] border border-dashed border-line-strong px-4 py-3 transition-colors hover:bg-paper">
            <I role="upload" size={18} className="text-muted" />
            <div className="flex-1">
              {upload ? (
                <div>
                  <div className="font-medium">{upload.title}</div>
                  <div className="text-xs text-muted">{upload.name} · {upload.ops} GET operations · {upload.kb} KB after trimming</div>
                </div>
              ) : (
                <div>
                  <div className="font-medium">Upload an OpenAPI file</div>
                  <div className="text-xs text-muted">.json, .yaml or .yml, up to 10 MB. Parsed in the browser; only GET operations are sent.</div>
                </div>
              )}
            </div>
            {upload && <Button size="sm" variant="ghost" onClick={(e) => { e.preventDefault(); setUpload(null); }}>Remove</Button>}
            <input type="file" accept=".json,.yaml,.yml" className="hidden" onChange={(e) => e.target.files?.[0] && onFile(e.target.files[0])} />
          </label>
          {uploadError && <div className="mt-2 text-xs text-err">{uploadError}</div>}
        </Card>

        <Card title="What the integration must cover" action={<span className="label num">{options.length}/6</span>}>
          <div className="grid gap-2.5 sm:grid-cols-3">
            {BRIEF.map((b) => {
              const on = options.includes(b.id);
              return (
                <button key={b.id} onClick={() => setOptions(on ? options.filter((x) => x !== b.id) : [...options, b.id])} className={`rounded-[10px] border p-3 text-left transition-colors ${on ? "border-accent-line bg-accent-soft/60" : "border-line hover:bg-paper"}`}>
                  <div className="flex items-center justify-between">
                    <span className="font-medium">{b.label}</span>
                    <Checkbox on={on} />
                  </div>
                  <div className="mt-1 text-xs text-muted">{b.detail}</div>
                </button>
              );
            })}
          </div>
        </Card>

        <Card title="Output">
          <div className="flex gap-2">
            <div className="flex items-center gap-2 rounded-[10px] border border-accent-line bg-accent-soft/60 px-3 py-2 font-medium"><span className="size-2 bg-accent" />TypeScript</div>
            <div className="hatch flex items-center gap-2 rounded-[10px] border border-line px-3 py-2 text-faint" title="Only tested code ships. A Python export would not be the code that ran in the sandbox.">
              <span className="size-2 border border-line-strong" />Python <span className="text-[11px]">not offered</span>
            </div>
          </div>
          <p className="mt-2 text-xs text-muted">The download is the exact runtime that ran in the sandbox, plus the validated manifest. Same hashes end to end.</p>
        </Card>

        <div className="flex flex-wrap items-center justify-end gap-3">
          {!!ready && !canGenerate && options.length > 0 && <span className="text-[12.5px] text-muted">Add and check a model key to continue.</span>}
          <Button variant="primary" disabled={!canGenerate} onClick={start}>
            Generate integration <I role="next" size={14} />
          </Button>
        </div>
      </div>

      <aside className="space-y-4">
        <ModelKeysCard
          footer={
            canFixture && !keyed ? (
              <label className="flex cursor-pointer items-start gap-2.5 rounded-[10px] border border-dashed border-line-strong p-2.5 text-[12.5px] text-muted">
                <input type="checkbox" className="sr-only" checked={fixture} onChange={(e) => setFixture(e.target.checked)} />
                <span className="mt-px"><Checkbox on={fixture} /></span>
                <span>No key yet? Use the recorded Calendly manifest. It is labelled as a fixture everywhere and no model is called.</span>
              </label>
            ) : null
          }
        />
        <Card title="How it works">
          <ol className="space-y-2.5 text-[13px]">
            {[
              ["Read", "Find the OpenAPI spec (body-sniffed, never trusted by status code) or crawl the docs."],
              ["Shortlist", "Score GET endpoints for users and usage, so the model sees a dozen, not hundreds."],
              ["Extract", "The model writes manifest JSON only. Never code."],
              ["Validate", "Every path, param, field and quote is checked against the spec. Failures go back to the model, 3 tries."],
              ["Test", "Mock or live sandbox, then a property replay. Production unlocks on a signed pass."],
            ].map(([t, d], i) => (
              <li key={t} className="flex gap-2.5"><span className="num font-mono text-[11px] text-faint">{String(i + 1).padStart(2, "0")}</span><div><div className="font-medium">{t}</div><div className="text-xs text-muted">{d}</div></div></li>
            ))}
          </ol>
        </Card>
        <Card title="Safeguards, always on" action={<NextLink href="/guardrails" className="text-[12px] text-accent hover:underline">All guardrails</NextLink>}>
          <ul className="space-y-1.5 text-[13px]">
            {["GET requests only", "Host locked to the documented API", "No private or internal addresses", "Tokens never reach the model or storage", "Every endpoint backed by a docs quote", "PII masked in logs, previews, fixtures", "Production needs a signed replay pass"].map((s) => (
              <li key={s} className="flex items-start gap-2.5"><Mark tone="ok" className="mt-[5px]" />{s}</li>
            ))}
          </ul>
        </Card>
        <div className="flex gap-2 rounded-[14px] border border-dashed border-line-strong p-3 text-xs text-muted">
          <I role="discover" size={14} className="mt-px" />
          The Calendly URL is an old-style link that redirects. Detection follows it, rejects two HTML decoys and finds the real spec.
        </div>
      </aside>
    </div>
  );
}
