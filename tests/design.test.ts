import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { ICONS } from "@/components/icons";

const files = (dir: string): string[] =>
  readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? files(p) : /\.(tsx|css)$/.test(f) ? [p] : [];
  });
const ui = [...files("app"), ...files("components")].map((p) => [p, readFileSync(p, "utf8")] as const);

describe("design rules", () => {
  it("gives every icon role its own glyph", () => {
    const glyphs = Object.values(ICONS);
    expect(new Set(glyphs).size).toBe(glyphs.length);
  });

  it("imports runeicons only through the registry, and never a sparkles glyph", () => {
    for (const [p, src] of ui) {
      if (!p.endsWith("icons.tsx")) expect(src, p).not.toMatch(/from "runeicons-react"/);
      expect(src, p).not.toMatch(/Sparkle/);
    }
  });

  it("never renders the same icon role twice in one file", () => {
    for (const [p, src] of ui) {
      const roles = [...src.matchAll(/role="(\w+)"/g)].map((m) => m[1]).filter((r) => r in ICONS);
      const dupes = roles.filter((r, k) => roles.indexOf(r) !== k);
      expect(dupes, p).toEqual([]);
    }
  });

  it("uses no shadows", () => {
    for (const [p, src] of ui) expect(src, p).not.toMatch(/shadow|drop-shadow/);
  });
});

describe("security rules", () => {
  it("never reads a model key from the environment or browser storage", () => {
    for (const [p, src] of ui) {
      expect(src, p).not.toMatch(/GEMINI_API_KEY|GROQ_API_KEY/);
      if (!p.endsWith("local.ts")) expect(src, p).not.toMatch(/localStorage[.\[]/);
    }
  });

  it("escapes manifest text before it is rendered as HTML", async () => {
    const { highlight } = await import("sugar-high");
    const html = highlight('"<img src=x onerror=alert(1)>"');
    expect(html).not.toContain("<img");
  });
});
