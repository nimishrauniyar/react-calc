import type { Metadata } from "next";
import { Card, Mark, PageTitle, type Tone } from "@/components/ui";

export const metadata: Metadata = { title: "Guardrails · Integration Builder" };

type Rule = { name: string; body: string; where: string };
type Layer = { id: string; title: string; tone: Tone; intro: string; rules: Rule[] };

const LAYERS: Layer[] = [
  {
    id: "generation",
    title: "Generation",
    tone: "accent",
    intro: "The model only drafts data. Nothing it writes is executed.",
    rules: [
      { name: "Manifest JSON only", body: "The model returns a manifest, never code. A hand-written runtime runs it, so the same code is exercised in the sandbox, in production and in the downloaded zip.", where: "lib/llm/prompts.ts" },
      { name: "Checked against the docs", body: "Every endpoint, parameter, response field and JSONPath must exist in the OpenAPI spec. Every evidence quote must appear verbatim in the docs text. Anything else is rejected with the exact error and sent back for up to 3 attempts.", where: "lib/manifest/validate.ts" },
      { name: "Confidence is computed", body: "The score comes from validator facts (endpoints found, fields resolved, quotes verified, gaps recorded). The model's own confidence is shown but never used.", where: "lib/manifest/confidence.ts" },
      { name: "Gaps stay visible", body: "A field the docs do not support is recorded as a gap with a reason and a suggestion. It is never guessed. You accept it or change the metric.", where: "Review screen" },
    ],
  },
  {
    id: "requests",
    title: "Every request",
    tone: "ok",
    intro: "Enforced inside the runtime, so it travels with the downloaded client.",
    rules: [
      { name: "GET only", body: "Any other method throws before the network is touched. The sandbox also fires a POST on purpose and checks that it is blocked.", where: "lib/runtime/guard.ts" },
      { name: "HTTPS only", body: "Plain http is refused, including on pagination links the API returns.", where: "lib/runtime/guard.ts" },
      { name: "Host lock", body: "Requests may only go to the host in the manifest's base URL. A next-page link that points elsewhere is blocked, which stops a hostile response from steering the client.", where: "lib/runtime/guard.ts" },
      { name: "Retries with limits", body: "429 and 5xx back off, honouring Retry-After, up to the manifest's retry cap. A 401 gets one token refresh when a refresh hook is configured, then a plain-language hint instead of a loop.", where: "lib/runtime/request.ts" },
    ],
  },
  {
    id: "network",
    title: "Server-side fetching",
    tone: "ok",
    intro: "Where this app itself fetches a URL you gave it: docs, specs and live sandbox calls.",
    rules: [
      { name: "No private targets", body: "Loopback, link-local, RFC1918, carrier-grade NAT, multicast and IPv6 private ranges are blocked, as are localhost, .local and .internal names. The address is checked after DNS resolution.", where: "lib/net/ssrf.ts" },
      { name: "No credentials in URLs", body: "URLs carrying a username or password are refused.", where: "lib/net/ssrf.ts" },
      { name: "Redirects are re-checked", body: "Redirects are followed manually and each hop goes through the same check, so a public page cannot bounce the server to an internal address.", where: "lib/net/ssrf.ts" },
      { name: "Body sniffing", body: "A 200 response is not trusted as a spec. The body must parse as OpenAPI, which rejects the HTML pages some docs sites serve at /openapi.json.", where: "lib/ingest/sniff.ts" },
    ],
  },
  {
    id: "data",
    title: "Personal data",
    tone: "warn",
    intro: "Real emails and names should not leave the run.",
    rules: [
      { name: "Masked everywhere that is stored or shown", body: "Emails, names and tokens are masked deterministically (a***.1f2e@d***.com), so the same person stays the same row without being identifiable. This covers logs, previews, request logs and recorded fixtures.", where: "lib/runtime/mask.ts" },
      { name: "Verified, not assumed", body: "Each sandbox run scans its own output for unmasked emails and fails the guardrail if it finds one.", where: "app/api/run/route.ts" },
      { name: "Replay uses masked fixtures", body: "The replay gate reruns recorded, already masked responses. No live data is kept to do it.", where: "lib/replay/replay.ts" },
    ],
  },
  {
    id: "secrets",
    title: "Keys and tokens",
    tone: "err",
    intro: "Yours stay yours.",
    rules: [
      { name: "Bring your own model key", body: "Typed in the browser, verified with a free metadata call, sent with one request, used once, dropped. Held in memory only. An opt-in keeps it in sessionStorage until the tab closes. Never in localStorage, env vars, URLs, logs or the zip.", where: "lib/client/keys.ts" },
      { name: "API tokens", body: "Same rule. A target-API token is held in memory, goes to the server for one request, and is never written to a log line, a fixture or the exported client.", where: "app/api/run/route.ts" },
      { name: "Scrubbed errors", body: "Anything key-shaped is removed from error text before it reaches the browser or a log, along with the exact key in use.", where: "lib/llm/keys.ts" },
      { name: "Never sent to the model", body: "Tokens for the target API are not part of any prompt. The model sees docs text and nothing about you.", where: "lib/llm/prompts.ts" },
    ],
  },
  {
    id: "limits",
    title: "Caps",
    tone: "warn",
    intro: "A bad manifest cannot run away.",
    rules: [
      { name: "Sandbox", body: "10 calls, 50 records per entity, 20 seconds.", where: "app/api/run/route.ts" },
      { name: "Production", body: "300 calls, 5,000 records per entity, 50 seconds. A cap hit is reported as a stop reason, not a silent truncation.", where: "app/api/run/route.ts" },
      { name: "Request size", body: "Uploaded specs are trimmed to GET operations in the browser and refused above 4 MB afterwards.", where: "app/api/generate/route.ts" },
    ],
  },
  {
    id: "gate",
    title: "Production gate",
    tone: "accent",
    intro: "Production does not unlock because a button is enabled.",
    rules: [
      { name: "Signed replay report", body: "A passing replay produces a report that the server signs with HMAC-SHA256. The production route verifies the signature itself.", where: "lib/sign.ts" },
      { name: "Hashes must match", body: "The report carries the manifest hash and the runtime hash. Edit the manifest or change the runtime and the old pass no longer counts.", where: "app/api/run/route.ts" },
      { name: "Secret required in production", body: "If REPLAY_SECRET is missing on a production deploy, signing throws instead of falling back to a dev secret.", where: "lib/sign.ts" },
      { name: "A named approver", body: "The run asks for an approver name and an explicit confirmation, and the run records what it ran with.", where: "Production screen" },
    ],
  },
  {
    id: "web",
    title: "The web app",
    tone: "ok",
    intro: "Standard hardening around everything above.",
    rules: [
      { name: "Headers", body: "CSP with frame-ancestors none, object-src none and connect-src self, plus nosniff, no-referrer and a locked-down permissions policy.", where: "next.config.ts" },
      { name: "No caching of API responses", body: "Every API route replies no-store, so keys and results are never cached by a proxy.", where: "next.config.ts" },
      { name: "Escaped rendering", body: "Manifest and docs text is HTML-escaped before display, so a hostile spec cannot inject markup. A test locks this in.", where: "tests/design.test.ts" },
      { name: "Rate limits", body: "Detect, generate and key check are limited per IP.", where: "lib/net/limit.ts" },
    ],
  },
];

const RUN_CHECKS = [
  ["GET only", "Every recorded request was GET, and a POST self-test was blocked."],
  ["Host locked", "Every request went to the manifest's host and no other."],
  ["Token never logged", "The token does not appear in any log line or fixture."],
  ["PII masked", "No raw email in logs, previews or fixtures."],
  ["Caps respected", "Calls, records and time stayed under the stage limits."],
  ["Canonical schema", "Every record validates against the CloudEagle user and usage schemas."],
];

const NOT_COVERED = [
  ["The replay signature is not authentication.", "It proves a replay passed here for this exact manifest and runtime. Anyone who can reach the app can ask for one. Put auth in front before sharing production runs."],
  ["Mock runs prove shape, not behaviour.", "The mock is built from the spec. It cannot show how the real API paginates under load or what it returns for edge cases. The live sandbox can."],
  ["Masking is pattern based.", "Emails, names and token-like strings are covered. A personal detail in a free-text field the manifest never maps is out of scope because it is never read."],
  ["Rate limits are per instance.", "Serverless instances do not share memory, so the limiter slows abuse but does not stop a determined one."],
  ["The CSP allows inline scripts.", "The framework needs them without nonce setup. Framing, plugins and outside connections are still blocked."],
];

export default function Guardrails() {
  return (
    <div className="mx-auto max-w-5xl px-4 py-8 sm:px-8">
      <PageTitle eyebrow="Safety" title="Guardrails">
        Every limit this app places on the model, on the code it produces, on your data and on production. Each one names the file that enforces it.
      </PageTitle>

      <pre aria-label="How the layers stack" className="brackets mt-6 overflow-x-auto border border-line bg-panel p-4 font-mono text-[12px] leading-[1.6] text-muted">{`  docs ──> [ generation ] ──> manifest ──> [ every request ] ──> API
              validated             GET only, https, host lock
                |                          |
         [ server fetching ]        [ personal data ]
         no private targets         masked in logs, previews, fixtures
                                           |
   [ keys and tokens ] ── memory only      v
   [ caps ] ── bounded runs        [ production gate ]
                                   signed replay, hashes must match`}</pre>

      <nav aria-label="Sections" className="mt-5 flex flex-wrap gap-1.5">
        {LAYERS.map((l) => (
          <a key={l.id} href={`#${l.id}`} className="rounded-[8px] border border-line bg-panel px-2.5 py-1 text-[12.5px] text-muted transition-colors hover:border-line-strong hover:text-ink">{l.title}</a>
        ))}
        <a href="#checks" className="rounded-[8px] border border-line bg-panel px-2.5 py-1 text-[12.5px] text-muted transition-colors hover:border-line-strong hover:text-ink">Run checks</a>
        <a href="#limits-of-this" className="rounded-[8px] border border-line bg-panel px-2.5 py-1 text-[12.5px] text-muted transition-colors hover:border-line-strong hover:text-ink">What it does not cover</a>
      </nav>

      <div className="mt-6 space-y-4">
        {LAYERS.map((l, n) => (
          <section key={l.id} id={l.id} className="scroll-mt-4">
            <Card
              pad={false}
              title={<span><span className="num mr-2 text-faint">{String(n + 1).padStart(2, "0")}</span>{l.title}</span>}
              action={<Mark tone={l.tone}>{l.rules.length} rules</Mark>}
            >
              <p className="border-b border-line px-4 py-2.5 text-[13px] text-muted">{l.intro}</p>
              <ul>
                {l.rules.map((r, k) => (
                  <li key={r.name} className={`grid gap-1 px-4 py-3 sm:grid-cols-[210px_minmax(0,1fr)] sm:gap-5 ${k ? "border-t border-line" : ""}`}>
                    <div className="text-[13.5px] font-medium">{r.name}</div>
                    <div>
                      <p className="text-[13px] text-muted">{r.body}</p>
                      <code className="mt-1.5 inline-block rounded-[5px] border border-line bg-paper px-1.5 py-px font-mono text-[11px] text-faint">{r.where}</code>
                    </div>
                  </li>
                ))}
              </ul>
            </Card>
          </section>
        ))}

        <section id="checks" className="scroll-mt-4">
          <Card pad={false} title="Checked on every sandbox run" action={<Mark tone="ok">6 checks</Mark>}>
            <p className="border-b border-line px-4 py-2.5 text-[13px] text-muted">These are measured from the run itself, not claimed. The Sandbox screen shows each one as pass or fail with the numbers behind it.</p>
            <ul>
              {RUN_CHECKS.map(([name, body], k) => (
                <li key={name} className={`grid gap-1 px-4 py-2.5 sm:grid-cols-[210px_minmax(0,1fr)] sm:gap-5 ${k ? "border-t border-line" : ""}`}>
                  <div className="text-[13.5px] font-medium">{name}</div>
                  <p className="text-[13px] text-muted">{body}</p>
                </li>
              ))}
            </ul>
          </Card>
        </section>

        <section id="limits-of-this" className="scroll-mt-4">
          <Card pad={false} title="What this does not cover" action={<Mark tone="warn">{NOT_COVERED.length} known limits</Mark>}>
            <p className="border-b border-line px-4 py-2.5 text-[13px] text-muted">Stated plainly, so nobody assumes more protection than exists.</p>
            <ul>
              {NOT_COVERED.map(([name, body], k) => (
                <li key={name} className={`px-4 py-3 ${k ? "border-t border-line" : ""}`}>
                  <div className="text-[13.5px] font-medium">{name}</div>
                  <p className="mt-0.5 text-[13px] text-muted">{body}</p>
                </li>
              ))}
            </ul>
          </Card>
        </section>
      </div>
    </div>
  );
}
