import { safeFetch } from "../net/ssrf";
import { looksLikeSpec } from "./sniff";

export type Detection = {
  kind: "openapi" | "html";
  finalUrl: string;
  specUrl?: string;
  specText?: string;
  html?: string;
  trail: { check: string; result: string }[];
};

const UA = { "User-Agent": "integration-builder/0.1 (+read-only docs fetch)" };

async function getText(url: string, accept = "*/*"): Promise<{ ok: boolean; status: number; text: string; url: string; type: string }> {
  try {
    const { res, url: final } = await safeFetch(url, { headers: { ...UA, Accept: accept } });
    const text = res.ok ? await res.text() : "";
    return { ok: res.ok, status: res.status, text, url: final, type: res.headers.get("content-type") ?? "" };
  } catch (e) {
    return { ok: false, status: 0, text: String(e instanceof Error ? e.message : e), url, type: "" };
  }
}

function specLinks(text: string, base: string): string[] {
  const out = new Set<string>();
  const re = /(?:href=["']|\]\(|OpenAPI:\s*|\s)(https?:\/\/[^\s"'()<>]+|\/[^\s"'()<>]+)/gi;
  for (const m of text.matchAll(re)) {
    const raw = m[1];
    if (!/openapi|swagger|api-docs|spec/i.test(raw)) continue;
    if (!/\.(json|ya?ml)(\?|$)/i.test(raw) && !/openapi|swagger/i.test(raw.split("/").pop() ?? "")) continue;
    try {
      const u = new URL(raw, base);
      if (u.protocol === "https:") out.add(u.toString());
    } catch {}
  }
  return [...out];
}

export async function detect(input: string): Promise<Detection> {
  const trail: Detection["trail"] = [];
  const first = await getText(input);
  if (!first.ok) {
    trail.push({ check: input, result: first.status ? `HTTP ${first.status}` : first.text });
    throw Object.assign(new Error(`Could not read ${input}`), { trail });
  }
  const finalUrl = first.url;
  trail.push({ check: input, result: finalUrl !== input ? `redirected to ${finalUrl}` : `HTTP ${first.status}` });
  if (looksLikeSpec(first.text)) {
    trail.push({ check: "body sniff", result: "OpenAPI document" });
    return { kind: "openapi", finalUrl, specUrl: finalUrl, specText: first.text, trail };
  }

  const origin = new URL(finalUrl).origin;
  const tried = new Set<string>();
  const trySpec = async (url: string, why: string): Promise<Detection | null> => {
    if (tried.has(url) || tried.size > 14) return null;
    tried.add(url);
    const r = await getText(url, "application/json, application/yaml, text/yaml, */*");
    if (r.ok && looksLikeSpec(r.text)) {
      trail.push({ check: `${why}: ${url}`, result: "OpenAPI document" });
      return { kind: "openapi", finalUrl, specUrl: r.url, specText: r.text, trail };
    }
    const result = !r.ok ? (r.status ? `HTTP ${r.status}` : "unreachable") : /html/i.test(r.type) || /^\s*</.test(r.text) ? "200 but HTML, rejected" : "200 but not a spec, rejected";
    trail.push({ check: `${why}: ${url}`, result });
    return null;
  };

  for (const link of specLinks(first.text, finalUrl)) {
    const hit = await trySpec(link, "link on page");
    if (hit) return hit;
  }

  const llms = await getText(`${origin}/llms.txt`);
  if (llms.ok && !/^\s*</.test(llms.text)) {
    trail.push({ check: `${origin}/llms.txt`, result: "found index" });
    for (const link of specLinks(llms.text, origin)) {
      const hit = await trySpec(link, "llms.txt");
      if (hit) return hit;
    }
    const mdUrl = `${finalUrl.replace(/\/$/, "")}.md`;
    const md = await getText(mdUrl);
    if (md.ok && !/^\s*</.test(md.text)) {
      for (const link of specLinks(md.text, origin)) {
        const hit = await trySpec(link, "page markdown header");
        if (hit) return hit;
      }
    }
  } else {
    trail.push({ check: `${origin}/llms.txt`, result: "not found" });
  }

  const catalog = await getText(`${origin}/.well-known/api-catalog`, "application/linkset+json, application/json");
  if (catalog.ok) {
    try {
      const j = JSON.parse(catalog.text);
      const hrefs: string[] = (j.linkset ?? []).flatMap((l: any) => (l["service-desc"] ?? []).map((d: any) => d.href));
      trail.push({ check: `${origin}/.well-known/api-catalog`, result: `${hrefs.length} service-desc links` });
      for (const h of hrefs) {
        const hit = await trySpec(new URL(h, origin).toString(), "api-catalog");
        if (hit) return hit;
      }
    } catch {
      trail.push({ check: `${origin}/.well-known/api-catalog`, result: "not JSON" });
    }
  }

  for (const p of ["/openapi.json", "/openapi.yaml", "/swagger.json", "/v3/api-docs", "/api-docs/openapi.json"]) {
    const hit = await trySpec(`${origin}${p}`, "common path");
    if (hit) return hit;
  }

  trail.push({ check: "result", result: "no spec found, using HTML docs" });
  return { kind: "html", finalUrl, html: first.text, trail };
}
