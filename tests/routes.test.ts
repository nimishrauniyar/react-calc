import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { POST as runRoute } from "@/app/api/run/route";
import { POST as replayRoute } from "@/app/api/replay/route";
import { POST as generateRoute } from "@/app/api/generate/route";
import { POST as keyCheck } from "@/app/api/keys/check/route";
import { CALENDLY_OFFLINE } from "@/lib/llm/offline";
import type { SpecDigest } from "@/lib/types";

const docs = JSON.parse(readFileSync("tests/fixtures/calendly.docs.json", "utf8")) as { digest: SpecDigest };
const post = (body: unknown, ip = "9.9.9.9") => new Request("http://x/api", { method: "POST", headers: { "content-type": "application/json", "x-forwarded-for": ip }, body: JSON.stringify(body) });

async function events(res: Response) {
  const text = await res.text();
  return text.split("\n\n").filter((l) => l.startsWith("data:")).map((l) => JSON.parse(l.slice(5)));
}

async function sandboxFixtures() {
  const res = await runRoute(post({ manifest: CALENDLY_OFFLINE, digest: docs.digest, mode: "mock", stage: "sandbox" }));
  const done = (await events(res)).find((e) => e.type === "done");
  return done as { fixtures: unknown[]; counts: { users: number; usage: number }; since: string };
}

describe("signed production gate", () => {
  it("signs a passing replay, then lets production run with it", async () => {
    const d = await sandboxFixtures();
    const rep = await (await replayRoute(post({ manifest: CALENDLY_OFFLINE, fixtures: d.fixtures, expected: { ...d.counts, since: d.since } }))).json();
    expect(rep.report.passed).toBe(true);
    const res = await runRoute(post({ manifest: CALENDLY_OFFLINE, digest: docs.digest, mode: "mock", stage: "production", report: rep.report, signature: rep.signature }));
    expect(res.status).toBe(200);
    expect((await events(res)).some((e) => e.type === "done")).toBe(true);
  });

  it("refuses production without a report, with a forged signature, or after the manifest changed", async () => {
    const d = await sandboxFixtures();
    const rep = await (await replayRoute(post({ manifest: CALENDLY_OFFLINE, fixtures: d.fixtures, expected: { ...d.counts, since: d.since } }))).json();
    const base = { manifest: CALENDLY_OFFLINE, digest: docs.digest, mode: "mock", stage: "production" };
    expect((await runRoute(post(base))).status).toBe(403);
    expect((await runRoute(post({ ...base, report: rep.report, signature: "0".repeat(64) }))).status).toBe(403);
    expect((await runRoute(post({ ...base, report: { ...rep.report, passed: true, manifestHash: "x" }, signature: rep.signature }))).status).toBe(403);
    const edited = structuredClone(CALENDLY_OFFLINE);
    edited.app = "Edited";
    expect((await runRoute(post({ ...base, manifest: edited, report: rep.report, signature: rep.signature }))).status).toBe(403);
  });

  it("refuses live mode without a token and blocks private hosts", async () => {
    expect((await runRoute(post({ manifest: CALENDLY_OFFLINE, mode: "live", stage: "sandbox" }))).status).toBe(400);
    const internal = { ...structuredClone(CALENDLY_OFFLINE), base_url: "https://127.0.0.1" };
    expect((await runRoute(post({ manifest: internal, mode: "live", stage: "sandbox", token: "12345678" }))).status).toBe(403);
  });
});

describe("key handling at the routes", () => {
  it("rejects generate without a key and with a malformed one, never echoing it", async () => {
    const src = { kind: "url", url: "https://example.com" };
    expect((await generateRoute(post({ source: src }, "1.1.1.1"))).status).toBe(400);
    const res = await generateRoute(post({ source: src, keys: { gemini: "AIza-not-a-real-key" } }, "1.1.1.2"));
    expect(res.status).toBe(400);
    expect(await res.text()).not.toContain("AIza-not");
  });

  it("answers the key check with a verdict only, and rate limits repeat callers", async () => {
    const r = await keyCheck(post({ provider: "gemini", key: "short" }, "2.2.2.2"));
    expect(await r.json()).toEqual({ provider: "gemini", verdict: "malformed" });
    let last = 200;
    for (let i = 0; i < 25; i++) last = (await keyCheck(post({ provider: "gemini", key: "short" }, "3.3.3.3"))).status;
    expect(last).toBe(429);
  });
});
