import { manifestHash } from "@/lib/codegen/hash";
import { RUNTIME_HASH } from "@/lib/codegen/runtime-source.generated";
import { ManifestSchema, UsageSchema, UserSchema } from "@/lib/manifest/schema";
import { createMockFetch } from "@/lib/mock/fromSchema";
import { assertPublicUrl } from "@/lib/net/ssrf";
import { toFixture, type Fixture } from "@/lib/replay/replay";
import { ApiError, createClient, GuardError, guardRequest, isMaskedEmail, maskDeep, maskToken } from "@/lib/runtime";
import type { ExchangeRecord, LogEvent, Manifest, UsageEvent, User } from "@/lib/runtime/types";
import { verify } from "@/lib/sign";
import { bad, sse } from "@/lib/sse";
import type { SpecDigest } from "@/lib/types";

export const runtime = "nodejs";
export const maxDuration = 60;

type Body = {
  manifest?: unknown;
  digest?: SpecDigest;
  mode?: "mock" | "live";
  stage?: "sandbox" | "production";
  token?: string;
  since?: string;
  report?: { manifestHash: string; runtimeHash: string; passed: boolean };
  signature?: string;
};

const LIMITS = {
  sandbox: { maxCalls: 10, maxRecords: 50, timeoutMs: 20000 },
  production: { maxCalls: 300, maxRecords: 5000, timeoutMs: 50000 },
};

const EMAIL_RE = /[^\s"'<>@]+@[^\s"'<>@]+\.[A-Za-z]{2,}/g;

export async function POST(req: Request) {
  const b = (await req.json().catch(() => null)) as Body | null;
  const parsed = ManifestSchema.safeParse(b?.manifest);
  if (!b || !parsed.success) return bad("manifest is not valid");
  const manifest = parsed.data as Manifest;
  const stage = b.stage === "production" ? "production" : "sandbox";
  const mode = b.mode === "live" ? "live" : "mock";
  const mh = manifestHash(manifest);

  if (stage === "production") {
    const r = b.report;
    if (!r || !verify(r, b.signature)) return bad("Production is locked: the replay report is missing or its signature is invalid.", 403);
    if (!r.passed) return bad("Production is locked: the replay did not pass.", 403);
    if (r.manifestHash !== mh) return bad("Production is locked: the manifest changed after the replay. Re-run the sandbox.", 403);
    if (r.runtimeHash !== RUNTIME_HASH) return bad("Production is locked: the runtime changed after the replay. Re-run the sandbox.", 403);
  }
  if (mode === "live") {
    if (!b.token || b.token.length < 8) return bad("A token is required for live mode");
    try {
      await assertPublicUrl(manifest.base_url);
    } catch (e) {
      return bad(e instanceof Error ? e.message : String(e), 403);
    }
  }

  const token = mode === "live" ? b.token! : undefined;
  const limits = LIMITS[stage];
  const since = b.since ?? new Date(Date.now() - 30 * 86400000).toISOString();

  return sse(req, async (send, signal) => {
    const logs: LogEvent[] = [];
    const exchanges: ExchangeRecord[] = [];
    const fixtures: Fixture[] = [];
    const secrets = token ? [token] : [];
    const previewLimit = stage === "sandbox" ? 50 : 200;
    const preview: { users: User[]; usage: UsageEvent[] } = { users: [], usage: [] };
    let invalid = 0;

    const client = createClient(manifest, {
      token,
      fetch: mode === "mock" ? (createMockFetch(manifest, b.digest) as typeof fetch) : (((url: string, init: RequestInit) => fetch(url, { ...init, signal: AbortSignal.any([signal, init.signal!].filter(Boolean)) })) as typeof fetch),
      limits,
      onLog: (e) => {
        logs.push(e);
        send({ type: "log", log: e });
      },
      onExchange: (r) => {
        exchanges.push(r);
        const u = new URL(r.url);
        send({ type: "request", req: { method: r.method, path: maskDeep(u.pathname + u.search, secrets), status: r.status, ms: r.latency_ms, attempt: r.attempt } });
        if (stage === "sandbox") fixtures.push(toFixture(r, (x) => maskDeep(x, secrets)));
      },
    });

    send({ type: "start", stage, mode, limits, manifestHash: mh, runtimeHash: RUNTIME_HASH, token: token ? maskToken(token) : null, since });
    let failure: { message: string; hint?: string; status?: number } | null = null;
    const statsTick = () => send({ type: "stats", stats: client.stats, counts: { users: preview.users.length, usage: preview.usage.length } });

    try {
      for await (const u of client.listUsers()) {
        if (signal.aborted) return;
        if (!UserSchema.safeParse(u).success) invalid++;
        const masked = maskDeep(u, secrets);
        if (preview.users.length < previewLimit) {
          preview.users.push(masked);
          send({ type: "record", entity: "users", row: masked });
        }
        if (client.stats.users % 25 === 0) statsTick();
      }
      statsTick();
      for await (const e of client.listUsage({ since })) {
        if (signal.aborted) return;
        if (!UsageSchema.safeParse(e).success) invalid++;
        const masked = maskDeep(e, secrets);
        if (preview.usage.length < previewLimit) {
          preview.usage.push(masked);
          send({ type: "record", entity: "usage", row: masked });
        }
        if (client.stats.usage % 25 === 0) statsTick();
      }
    } catch (e) {
      if (e instanceof ApiError) {
        const scopes = manifest.auth.scopes.length ? ` Required scopes from the docs: ${manifest.auth.scopes.join(", ")}.` : "";
        failure = { status: e.status, message: `${e.status} on ${e.url}: ${e.hint}`, hint: e.status === 401 || e.status === 403 ? `Check the token.${scopes}` : undefined };
      } else if (e instanceof GuardError) failure = { message: `Guard blocked a request: ${e.message}` };
      else failure = { message: e instanceof Error ? e.message : String(e) };
      send({ type: "failure", ...failure });
    }
    client.stats.elapsed_ms = Date.now() - client.stats.started_at;

    let getOnlySelfTest = false;
    try {
      guardRequest("POST", manifest.base_url, manifest.base_url);
    } catch (e) {
      getOnlySelfTest = e instanceof GuardError;
    }
    const outbound = JSON.stringify([logs, fixtures, preview]);
    const emails = outbound.match(EMAIL_RE) ?? [];
    const rawEmails = emails.filter((x) => !isMaskedEmail(x.replace(/^.*?([^\s"]+@)/, "$1").replace(/[",]+$/, "")) && !isMaskedEmail(x));
    const host = new URL(manifest.base_url).host;
    const s = client.stats;
    const total = s.users + s.usage;
    const guardrails = [
      { id: "get_only", label: "GET only", passed: getOnlySelfTest && exchanges.every((x) => x.method === "GET"), detail: `${exchanges.length} requests, all GET; POST self-test blocked` },
      { id: "host_lock", label: `Host locked to ${host}`, passed: s.hosts.every((h) => h === host), detail: s.hosts.join(", ") || "no requests" },
      { id: "token_hidden", label: "Token never logged", passed: !token || !outbound.includes(token), detail: token ? `${logs.length} log lines and ${fixtures.length} fixtures scanned` : "mock mode, no token" },
      { id: "pii_masked", label: "PII masked in logs, previews and fixtures", passed: rawEmails.length === 0, detail: rawEmails.length ? `${rawEmails.length} unmasked emails` : `${emails.length} emails, all masked` },
      { id: "caps", label: `Caps: ${limits.maxCalls} calls, ${limits.maxRecords} records/entity, ${limits.timeoutMs / 1000}s`, passed: s.calls <= limits.maxCalls && s.users <= limits.maxRecords && s.usage <= limits.maxRecords && s.elapsed_ms <= limits.timeoutMs + 2000, detail: `${s.calls} calls, ${total} records, ${(s.elapsed_ms / 1000).toFixed(1)}s` },
      { id: "schema", label: "Records match the canonical schema", passed: total > 0 && invalid === 0, detail: `${total - invalid}/${total} valid` },
    ];

    send({ type: "done", stats: s, guardrails, failure, fixtures: stage === "sandbox" ? fixtures : undefined, counts: { users: s.users, usage: s.usage }, manifestHash: mh, runtimeHash: RUNTIME_HASH, since });
  });
}
