import { bundle } from "@/lib/codegen/bundle";
import { RUNTIME_HASH } from "@/lib/codegen/runtime-source.generated";
import { loadDocs } from "@/lib/ingest/load";
import { SYSTEM_PROMPT, userPrompt } from "@/lib/llm/prompts";
import { parseKeys, scrub } from "@/lib/llm/keys";
import { complete, providers } from "@/lib/llm/router";
import { LlmError } from "@/lib/llm/types";
import { computeConfidence } from "@/lib/manifest/confidence";
import { validateManifest } from "@/lib/manifest/validate";
import type { Manifest } from "@/lib/runtime/types";
import { limited, tooMany } from "@/lib/net/limit";
import { bad, sse } from "@/lib/sse";
import type { SourceInput, Step, StepId, StepStatus, Validation, ValidationIssue } from "@/lib/types";

export const runtime = "nodejs";
export const maxDuration = 60;

const MAX_ATTEMPTS = 3;

function parseJson(text: string): unknown {
  const t = text.trim().replace(/^```(?:json)?\s*/i, "").replace(/```$/, "");
  return JSON.parse(t);
}

export async function POST(req: Request) {
  if (limited(req, "generate", 10)) return tooMany();
  const body = (await req.json().catch(() => null)) as { source?: SourceInput; options?: string[]; keys?: unknown; fixture?: boolean } | null;
  const { keys, rejected } = parseKeys(body?.keys);
  if (rejected.length) return bad(`malformed ${rejected.join(" and ")} key`);
  if (!keys.gemini && !keys.groq && !body?.fixture) return bad("a Gemini or Groq key is required");
  const source = body?.source;
  if (!source || (source.kind === "url" && !source.url) || (source.kind === "spec" && !source.specText)) return bad("source is required");
  if (source.kind === "spec" && source.specText.length > 4_000_000) return bad("spec too large after trimming (4 MB max)");
  const options = body?.options?.length ? body.options : ["client", "auth", "users_usage", "errors", "pagination", "logging"];

  return sse(req, async (send, signal) => {
    const t0: Partial<Record<StepId, number>> = {};
    const step = (id: StepId, status: StepStatus, finding?: string) => {
      if (status === "running") t0[id] = Date.now();
      const s: Step = { id, status, finding, ms: status === "running" ? undefined : Date.now() - (t0[id] ?? Date.now()) };
      send({ type: "step", step: s });
    };

    step("fetch_docs", "running");
    let docs;
    try {
      docs = await loadDocs(source);
    } catch (e) {
      step("fetch_docs", "error", e instanceof Error ? e.message : String(e));
      send({ type: "error", message: "The docs could not be read.", hint: "Upload the OpenAPI file instead (.json or .yaml)." });
      return;
    }
    const opsCount = docs.digest?.ops.length ?? 0;
    step("fetch_docs", "done", docs.kind === "openapi" ? `OpenAPI found: ${docs.title}, ${opsCount} GET operations` : `HTML docs: ${docs.pages?.length ?? 1} pages read`);
    send({ type: "docs", docs: { kind: docs.kind, sourceUrl: docs.sourceUrl, title: docs.title, shortlist: docs.shortlist, pages: docs.pages, trail: docs.trail, docsChars: docs.docsText.length } });

    step("shortlist", "running");
    if (docs.kind === "openapi") step("shortlist", "done", `${docs.shortlist.length} of ${opsCount} GET endpoints shortlisted (${Math.round(docs.docsText.length / 1000)}k chars sent)`);
    else step("shortlist", "warn", "HTML docs: no schema to shortlist from, the model reads the pages");

    const isCalendly = !!docs.digest?.servers.some((s) => s.includes("api.calendly.com"));
    const list = providers({ keys, fixture: !!body?.fixture && isCalendly });
    if (!list.length) {
      step("draft_manifest", "error", "No model key");
      send({ type: "error", message: "No model key for this source.", hint: "The recorded fixture only covers Calendly. Add a Gemini or Groq key on the Source screen." });
      return;
    }

    let providerIdx = 0;
    let providerName = list[0].name;
    let previous = "";
    let errors: ValidationIssue[] = [];
    let manifest: Manifest | null = null;
    let validation: Validation | null = null;
    let rejections = 0;
    let attempts = 0;
    let raw = "";

    for (let attempt = 1; attempt <= MAX_ATTEMPTS && !signal.aborted; attempt++) {
      attempts = attempt;
      send({ type: "attempt", n: attempt, max: MAX_ATTEMPTS });
      send({ type: "reset" });
      step("draft_manifest", "running");
      raw = "";
      try {
        const prompt = userPrompt({ docsText: docs.docsText, sourceUrl: docs.sourceUrl, options, previous, errors });
        for await (const chunk of complete(list, providerIdx, { system: SYSTEM_PROMPT, user: prompt, signal }, (p, reason) => {
          providerName = p.name;
          send({ type: "provider", name: p.name, model: p.model, reason });
        })) {
          providerIdx = chunk.provider;
          raw += chunk.text;
          send({ type: "delta", text: chunk.text });
        }
      } catch (e) {
        if (signal.aborted) return;
        step("draft_manifest", "error", scrub(e instanceof Error ? e.message : String(e), keys).slice(0, 200));
        const auth = e instanceof LlmError && e.kind === "auth";
        const quota = e instanceof LlmError && e.kind === "quota";
        send({ type: "error", message: auth ? "The model key was rejected." : quota ? "The model key is out of quota." : "Every model provider failed.", hint: auth ? "Check the key on the Source screen and try again." : quota ? "Wait a minute, or add the other provider's key as a fallback." : "Try again, or add the other provider's key as a fallback." });
        return;
      }

      let parsed: unknown;
      try {
        parsed = parseJson(raw);
      } catch {
        rejections++;
        errors = [{ path: "(root)", message: "response was not valid JSON" }];
        previous = raw;
        step("draft_manifest", "warn", `Attempt ${attempt}: output was not valid JSON`);
        continue;
      }
      const r = validateManifest(parsed, { digest: docs.digest, docsText: docs.docsText });
      manifest = r.manifest;
      validation = r.validation;
      if (r.validation.ok) {
        step("draft_manifest", "done", `Drafted by ${providerName} on attempt ${attempt}`);
        break;
      }
      rejections++;
      errors = r.validation.errors;
      previous = raw;
      step("draft_manifest", attempt < MAX_ATTEMPTS ? "warn" : "error", `Attempt ${attempt}: validator rejected ${r.validation.errors.length} issue${r.validation.errors.length > 1 ? "s" : ""}${attempt < MAX_ATTEMPTS ? ", retrying with the errors" : ""}`);
    }
    if (signal.aborted) return;

    const m = manifest;
    for (const id of ["detect_auth", "find_users", "find_usage"] as const) step(id, "running");
    if (m) {
      step("detect_auth", "done", `${m.auth.type}${m.auth.scopes.length ? `, scopes: ${m.auth.scopes.join(", ")}` : ""}`);
      const us = m.streams.filter((s) => s.entity === "users");
      step("find_users", us.length ? "done" : "error", us.length ? us.map((s) => s.request.replace("GET ", "")).join(" + ") : "no users endpoint");
      const ug = m.streams.filter((s) => s.entity === "usage");
      const gap = m.gaps.find((g) => /usage/i.test(g.field));
      step("find_usage", ug.length ? (ug.some((s) => s.confidence !== "high") ? "warn" : "done") : "warn", ug.length ? `${ug.map((s) => s.request.replace("GET ", "")).join(" + ")}${ug[0].note ? ` (${ug[0].note.split(".")[0]})` : ""}` : `gap: ${gap?.suggestion ?? "no usage endpoint"}`);
    } else {
      for (const id of ["detect_auth", "find_users", "find_usage"] as const) step(id, "error", "no valid manifest");
    }

    step("validate", "running");
    const v: Validation = validation ?? { ok: false, errors, warnings: [], facts: { endpoints: 0, endpointsVerified: 0, fieldsChecked: 0, fieldsVerified: 0, evidenceTotal: 0, evidenceVerified: 0 } };
    const f = v.facts;
    step("validate", v.ok ? (v.warnings.length ? "warn" : "done") : "error", v.ok ? `${f.endpointsVerified}/${f.endpoints} endpoints, ${f.fieldsVerified}/${f.fieldsChecked} fields, ${f.evidenceVerified}/${f.evidenceTotal} quotes verified` : `${v.errors.length} errors after ${attempts} attempts; edit the manifest in Review`);
    const confidence = computeConfidence(v, m, { rejections, attempts, structural: docs.kind === "openapi" });

    step("bundle", "running");
    let manifestHash: string | undefined;
    if (m && v.ok) {
      const b = bundle(m);
      manifestHash = b.manifestHash;
      step("bundle", "done", `client.ts + ${Object.keys(b.files).length - 3} runtime files, manifest ${b.manifestHash.slice(0, 8)}`);
    } else step("bundle", "error", "skipped: manifest is not valid");

    send({ type: "result", manifest: m ?? (() => { try { return parseJson(raw) as Manifest; } catch { return null; } })(), raw: m ? undefined : raw, validation: v, confidence, digest: docs.digest, docsText: docs.docsText, manifestHash, runtimeHash: RUNTIME_HASH, attempts, rejections, provider: providerName });
  });
}
