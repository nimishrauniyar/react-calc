import { createClient } from "../runtime/createClient";
import type { ExchangeRecord, Manifest, Stats, UsageEvent, User } from "../runtime/types";
import { UsageSchema, UserSchema } from "../manifest/schema";

export type Fixture = { key: string; status: number; headers: Record<string, string>; body: unknown };

export function fixtureKey(url: string): string {
  const u = new URL(url);
  const q = [...u.searchParams.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => `${k}=${v}`).join("&");
  return `GET ${u.pathname}${q ? `?${q}` : ""}`;
}

export function toFixture(r: ExchangeRecord, mask: (v: unknown) => unknown): Fixture {
  return { key: fixtureKey(r.url), status: r.status, headers: r.headers, body: mask(r.body) };
}

export type Check = { id: string; label: string; passed: boolean; detail: string; required: boolean };

export type ReplayResult = { passed: boolean; checks: Check[]; stats: Stats; users: User[]; usage: UsageEvent[] };

export async function replay(manifest: Manifest, fixtures: Fixture[], expected?: { users: number; usage: number; since?: string }): Promise<ReplayResult> {
  const queues = new Map<string, Fixture[]>();
  for (const f of fixtures) queues.set(f.key, [...(queues.get(f.key) ?? []), f]);
  const unrecorded: string[] = [];
  const fakeFetch = async (input: RequestInfo | URL): Promise<Response> => {
    const key = fixtureKey(String(input instanceof Request ? input.url : input));
    const q = queues.get(key);
    const f = q?.shift();
    if (!f) {
      unrecorded.push(key);
      return new Response(JSON.stringify({ error: "no fixture" }), { status: 404 });
    }
    return new Response(JSON.stringify(f.body), { status: f.status, headers: { "Content-Type": "application/json", ...f.headers } });
  };

  const client = createClient(manifest, { token: "replay", fetch: fakeFetch as typeof fetch, sleep: async () => {}, onLog: () => {}, limits: { maxCalls: 1000, maxRecords: 100000, timeoutMs: 60000 } });
  const users: User[] = [];
  const usage: UsageEvent[] = [];
  let error = "";
  try {
    for await (const u of client.listUsers()) users.push(u);
    if (manifest.streams.some((s) => s.entity === "usage")) for await (const e of client.listUsage({ since: expected?.since })) usage.push(e);
  } catch (e) {
    error = e instanceof Error ? e.message : String(e);
  }

  const badUsers = users.filter((u) => !UserSchema.safeParse(u).success).length;
  const badUsage = usage.filter((e) => !UsageSchema.safeParse(e).success).length;
  const withEmail = users.filter((u) => u.email.includes("@")).length;
  const ids = new Set(users.map((u) => u.external_id));
  const resolved = usage.filter((e) => ids.has(e.user_ref)).length;
  const stops = Object.entries(client.stats.stops);
  const leftover = [...queues.values()].reduce((n, q) => n + q.filter((f) => f.status < 400).length, 0);
  const pct = (a: number, b: number) => (b ? Math.round((100 * a) / b) : 100);

  const checks: Check[] = [
    { id: "ran", label: "Runtime completed on recorded responses", passed: !error, detail: error || "no errors", required: true },
    { id: "recorded", label: "Every request had a recorded response", passed: unrecorded.length === 0, detail: unrecorded.length ? `unrecorded: ${unrecorded.slice(0, 3).join(", ")}` : `${fixtures.length} fixtures served`, required: true },
    { id: "users_schema", label: "Users match the canonical schema", passed: users.length > 0 && badUsers === 0, detail: `${users.length - badUsers}/${users.length} valid`, required: true },
    { id: "usage_schema", label: "Usage events match the canonical schema", passed: badUsage === 0, detail: usage.length ? `${usage.length - badUsage}/${usage.length} valid` : "no usage stream", required: true },
    { id: "email_coverage", label: "At least 90% of users have an email", passed: pct(withEmail, users.length) >= 90, detail: `${pct(withEmail, users.length)}%`, required: true },
    { id: "refs_resolve", label: "Usage user_ref resolves to a synced user", passed: !usage.length || pct(resolved, usage.length) >= 90, detail: usage.length ? `${pct(resolved, usage.length)}% of ${usage.length}` : "no usage stream", required: true },
    { id: "pagination", label: "Every stream ended on a null cursor or a cap", passed: stops.length > 0 && stops.every(([, r]) => r !== "error"), detail: stops.map(([k, r]) => `${k}: ${r}`).join(", ") || "no streams ran", required: true },
    { id: "consumed", label: "All recorded pages were consumed", passed: leftover === 0, detail: leftover ? `${leftover} recorded responses never requested` : "none left over", required: false },
  ];
  if (expected) {
    checks.push({ id: "counts", label: "Counts match the sandbox run", passed: expected.users === users.length && expected.usage === usage.length, detail: `users ${users.length}/${expected.users}, usage ${usage.length}/${expected.usage}`, required: false });
  }
  return { passed: checks.every((c) => c.passed || !c.required), checks, stats: client.stats, users, usage };
}
