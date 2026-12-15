import type { DocsBundle, SourceInput } from "../types";
import { detect } from "./detect";
import { crawlDocs } from "./html";
import { buildDigest, docsTextFromDigest, shortlist } from "./openapi";
import { parseSpecText } from "./sniff";

export async function loadDocs(source: SourceInput): Promise<DocsBundle> {
  if (source.kind === "spec") {
    const { digest, info } = await buildDigest(parseSpecText(source.specText));
    const picked = shortlist(digest);
    return {
      kind: "openapi",
      sourceUrl: `upload:${source.name}`,
      title: digest.title,
      docsText: docsTextFromDigest(digest, picked, info),
      digest,
      shortlist: picked,
      trail: [{ check: `upload ${source.name}`, result: "OpenAPI document" }],
    };
  }
  const d = await detect(source.url);
  if (d.kind === "openapi" && d.specText) {
    const { digest, info } = await buildDigest(parseSpecText(d.specText));
    const picked = shortlist(digest);
    return {
      kind: "openapi",
      sourceUrl: d.specUrl ?? d.finalUrl,
      title: digest.title,
      docsText: docsTextFromDigest(digest, picked, info),
      digest,
      shortlist: picked,
      trail: d.trail,
    };
  }
  const { text, pages } = await crawlDocs(d.finalUrl);
  return { kind: "html", sourceUrl: d.finalUrl, title: new URL(d.finalUrl).hostname, docsText: text, shortlist: [], pages, trail: d.trail };
}
