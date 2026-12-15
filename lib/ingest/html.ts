import { safeFetch } from "../net/ssrf";

const KEYWORDS = /user|member|organi[sz]ation|invit|event|activity|audit|usage|auth|token|rate|limit|paginat|team|seat|licen/i;

async function readMarkdown(url: string): Promise<string | null> {
  const md = `${url.replace(/[#?].*$/, "").replace(/\/$/, "")}.md`;
  try {
    const { res } = await safeFetch(md, { headers: { Accept: "text/markdown, text/plain" } });
    if (res.ok) {
      const t = await res.text();
      if (!/^\s*</.test(t) && t.length > 200) return t;
    }
  } catch {}
  try {
    const res = await fetch(`https://r.jina.ai/${url}`, { headers: { Accept: "text/plain", "X-Return-Format": "markdown" }, signal: AbortSignal.timeout(30000) });
    if (res.ok) return await res.text();
  } catch {}
  return null;
}

function links(md: string, origin: string): string[] {
  const out = new Set<string>();
  for (const m of md.matchAll(/\]\((https?:\/\/[^)\s]+)\)/g)) {
    try {
      const u = new URL(m[1]);
      if (u.origin === origin) out.add(u.toString().replace(/[#].*$/, "").replace(/\.md$/, ""));
    } catch {}
  }
  return [...out];
}

export async function crawlDocs(startUrl: string, maxPages = 24, maxChars = 160000): Promise<{ text: string; pages: string[] }> {
  const origin = new URL(startUrl).origin;
  const first = await readMarkdown(startUrl);
  if (!first) throw new Error("Docs page could not be read as text");
  const pages = [startUrl];
  const parts = [`## Source: ${startUrl}\n\n${first}`];
  const queue = links(first, origin)
    .filter((u) => u !== startUrl)
    .sort((a, b) => Number(KEYWORDS.test(b)) - Number(KEYWORDS.test(a)))
    .filter((u) => KEYWORDS.test(u))
    .slice(0, maxPages - 1);
  for (let i = 0; i < queue.length; i += 4) {
    const batch = await Promise.all(queue.slice(i, i + 4).map(async (u) => [u, await readMarkdown(u)] as const));
    for (const [u, t] of batch) {
      if (!t) continue;
      pages.push(u);
      parts.push(`## Source: ${u}\n\n${t}`);
    }
    if (parts.join("").length > maxChars) break;
  }
  return { text: parts.join("\n\n").slice(0, maxChars), pages };
}
