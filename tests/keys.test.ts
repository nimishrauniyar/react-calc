import { describe, expect, it } from "vitest";
import { parseKeys, scrub } from "@/lib/llm/keys";
import { kindOf } from "@/lib/llm/gemini";
import { providers } from "@/lib/llm/router";

const G = "AIza" + "a".repeat(35);
const Q = "gsk_" + "b".repeat(52);

describe("bring-your-own keys", () => {
  it("accepts well-formed keys and drops malformed ones without echoing them", () => {
    const { keys, rejected } = parseKeys({ gemini: ` ${G} `, groq: "not-a-key" });
    expect(keys).toEqual({ gemini: G });
    expect(rejected).toEqual(["groq"]);
  });

  it("scrubs key-shaped text and the exact keys from error text", () => {
    const text = `bad request key=${G} and ${Q} and custom-secret-123`;
    const out = scrub(text, { gemini: "custom-secret-123" });
    expect(out).not.toContain(G);
    expect(out).not.toContain(Q);
    expect(out).not.toContain("custom-secret-123");
  });

  it("builds providers only from supplied keys, and the fixture only when asked", () => {
    expect(providers({ keys: {}, fixture: false })).toEqual([]);
    expect(providers({ keys: {}, fixture: true }).map((p) => p.name)).toEqual(["Offline fixture"]);
    expect(providers({ keys: { gemini: G, groq: Q }, fixture: true }).map((p) => p.name)).toEqual(["Gemini", "Groq"]);
  });

  it("separates a bad key from a quota problem", () => {
    expect(kindOf(401)).toBe("auth");
    expect(kindOf(400, "API key not valid")).toBe("auth");
    expect(kindOf(400, "bad schema")).toBe("request");
    expect(kindOf(429)).toBe("quota");
  });
});
