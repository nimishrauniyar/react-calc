import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { validateManifest } from "@/lib/manifest/validate";
import { computeConfidence } from "@/lib/manifest/confidence";
import { CALENDLY_OFFLINE } from "@/lib/llm/offline";
import { createMockFetch } from "@/lib/mock/fromSchema";
import { createClient, GuardError, guardRequest, maskDeep, isMaskedEmail } from "@/lib/runtime";
import type { ExchangeRecord, LogEvent, UsageEvent, User } from "@/lib/runtime";
import { replay, toFixture } from "@/lib/replay/replay";
import { queryAll } from "@/lib/runtime/jsonpath";
import type { SpecDigest } from "@/lib/types";

const docs = JSON.parse(readFileSync("tests/fixtures/calendly.docs.json", "utf8")) as { docsText: string; digest: SpecDigest };

async function sandbox(manifest = CALENDLY_OFFLINE) {
  const exchanges: ExchangeRecord[] = [];
  const logs: LogEvent[] = [];
  const client = createClient(manifest, {
    token: "cal_pat_SECRET123456",
    fetch: createMockFetch(manifest, docs.digest) as typeof fetch,
    sleep: async () => {},
    onExchange: (r) => exchanges.push(r),
    onLog: (e) => logs.push(e),
    limits: { maxCalls: 10, maxRecords: 50, timeoutMs: 20000 },
  });
  const users: User[] = [];
  const usage: UsageEvent[] = [];
  for await (const u of client.listUsers()) users.push(u);
  for await (const e of client.listUsage({ since: "2026-11-01T00:00:00Z" })) usage.push(e);
  return { client, users, usage, exchanges, logs };
}

describe("validator", () => {
  it("accepts the Calendly manifest against the real spec", () => {
    const { validation } = validateManifest(CALENDLY_OFFLINE, docs);
    expect(validation.errors).toEqual([]);
    expect(validation.facts.endpointsVerified).toBe(validation.facts.endpoints);
    expect(validation.facts.fieldsVerified).toBe(validation.facts.fieldsChecked);
    const c = computeConfidence(validation, CALENDLY_OFFLINE, { rejections: 0, attempts: 1, structural: true });
    expect(c.score).toBeGreaterThanOrEqual(80);
  });

  it("rejects invented endpoints, fields, params and quotes", () => {
    const bad = structuredClone(CALENDLY_OFFLINE);
    bad.streams[0].request = "GET /v2/users";
    bad.streams[1].map[1].path = "$.user_email_address";
    bad.streams[2].params.push({ name: "made_up", value: "1" });
    bad.streams[2].evidence[0].quote = "This endpoint returns every user and their last login time.";
    const { validation } = validateManifest(bad, docs);
    const msgs = validation.errors.map((e) => e.message).join("\n");
    expect(msgs).toContain("/v2/users is not a GET operation");
    expect(msgs).toContain("user_email_address does not exist");
    expect(msgs).toContain("no parameter named made_up");
    expect(msgs).toContain("quote not found verbatim");
  });

  it("rejects non-GET requests at the schema level", () => {
    const bad = structuredClone(CALENDLY_OFFLINE) as any;
    bad.streams[0].request = "POST /organization_memberships";
    expect(validateManifest(bad, docs).validation.ok).toBe(false);
  });
});

describe("runtime against the schema mock", () => {
  it("syncs users and usage, recovers from the injected 429, respects caps", async () => {
    const { client, users, usage, logs } = await sandbox();
    expect(client.stats.rate_limited).toBe(1);
    expect(client.stats.retries).toBeGreaterThanOrEqual(1);
    expect(client.stats.calls).toBeLessThanOrEqual(10);
    expect(users.length).toBeGreaterThan(16);
    expect(users.some((u) => u.status === "pending")).toBe(true);
    expect(usage.length).toBeGreaterThan(0);
    const ids = new Set(users.map((u) => u.external_id));
    expect(usage.every((e) => ids.has(e.user_ref))).toBe(true);
    expect(Object.values(client.stats.stops).every((s) => s === "end")).toBe(true);
    expect(JSON.stringify(logs)).not.toContain("SECRET123456");
    expect(JSON.stringify(logs)).not.toMatch(/[a-z]+\.[a-z]+@example\.com/);
  });

  it("guard blocks non-GET, other hosts and plain http", () => {
    expect(() => guardRequest("POST", "https://api.calendly.com/x", "https://api.calendly.com")).toThrow(GuardError);
    expect(() => guardRequest("GET", "https://evil.example/x", "https://api.calendly.com")).toThrow(/host/);
    expect(() => guardRequest("GET", "http://api.calendly.com/x", "https://api.calendly.com")).toThrow(/https/);
  });

  it("follows next_url pagination only on the locked host", async () => {
    const m = structuredClone(CALENDLY_OFFLINE);
    m.streams = [{ ...m.streams[0], pagination: { type: "next_url", next: "$.pagination.next_page" } }];
    let n = 0;
    const f = async () => {
      n++;
      if (n === 1) return new Response(JSON.stringify({ resource: { current_organization: "https://api.calendly.com/organizations/O1" } }));
      return new Response(JSON.stringify({ collection: [{ user: { uri: "u1", email: "a@b.co" } }], pagination: { next_page: "https://evil.example/next" } }));
    };
    const c = createClient(m, { fetch: f as any, sleep: async () => {}, onLog: () => {} });
    await expect(async () => {
      for await (const _ of c.listUsers());
    }).rejects.toThrow(GuardError);
  });
});

describe("replay", () => {
  it("passes on masked fixtures and joins usage to users", async () => {
    const s = await sandbox();
    const fixtures = s.exchanges.map((r) => toFixture(r, (b) => maskDeep(b)));
    expect(JSON.stringify(fixtures)).not.toMatch(/ada\.[a-z]+@example\.com/);
    const r = await replay(CALENDLY_OFFLINE, fixtures, { users: s.users.length, usage: s.usage.length, since: "2026-11-01T00:00:00Z" });
    expect(r.checks.filter((c) => !c.passed)).toEqual([]);
    expect(r.passed).toBe(true);
    expect(r.users.every((u) => isMaskedEmail(u.email))).toBe(true);
  });

  it("fails when an edited mapping breaks the canonical schema", async () => {
    const s = await sandbox();
    const fixtures = s.exchanges.map((r) => toFixture(r, (b) => maskDeep(b)));
    const edited = structuredClone(CALENDLY_OFFLINE);
    edited.streams[2].map[0].path = "$item.user_name";
    const r = await replay(edited, fixtures, { users: s.users.length, usage: s.usage.length, since: "2026-11-01T00:00:00Z" });
    expect(r.passed).toBe(false);
    expect(r.checks.find((c) => c.id === "refs_resolve")?.passed).toBe(false);
  });
});

describe("jsonpath", () => {
  it("handles wildcards and $item", () => {
    const d = { a: [{ b: [{ c: 1 }, { c: 2 }] }, { b: [{ c: 3 }] }] };
    expect(queryAll(d, "$.a[*].b[*].c")).toEqual([1, 2, 3]);
    expect(queryAll({}, "$item.x", { x: 5 })).toEqual([5]);
  });
});
