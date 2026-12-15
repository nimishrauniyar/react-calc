import { queryAll, queryOne } from "./jsonpath";
import { request, type Ctx } from "./request";
import type { Stream } from "./types";

export type Page = { body: unknown; records: unknown[]; page: number };

function nextFromLink(header: string | null): string | undefined {
  if (!header) return undefined;
  for (const part of header.split(",")) {
    const m = /<([^>]+)>\s*;\s*rel="?next"?/.exec(part);
    if (m) return m[1];
  }
  return undefined;
}

export async function* paginate(ctx: Ctx, stream: Stream, firstUrl: URL): AsyncGenerator<Page> {
  const p = stream.pagination;
  let url: URL | undefined = new URL(firstUrl);
  if (p.size_param && p.size) url.searchParams.set(p.size_param, String(p.size));
  let page = 0;
  let offset = 0;

  while (url) {
    const { body, headers } = await request(ctx, url.toString());
    const records = queryAll(body, stream.records.endsWith("[*]") ? stream.records : `${stream.records}[*]`);
    ctx.stats.pages++;
    yield { body, records, page };
    page++;

    let next: URL | undefined;
    if (p.type === "cursor" && p.next && p.param) {
      const cursor = queryOne(body, p.next);
      if (cursor !== undefined && cursor !== null && cursor !== "") {
        next = new URL(url);
        next.searchParams.set(p.param, String(cursor));
      }
    } else if (p.type === "next_url" && p.next) {
      const n = queryOne(body, p.next);
      if (typeof n === "string" && n) next = new URL(n, ctx.manifest.base_url);
    } else if (p.type === "link_header") {
      const n = nextFromLink(headers.get("link"));
      if (n) next = new URL(n, ctx.manifest.base_url);
    } else if ((p.type === "offset" || p.type === "page") && p.param && records.length > 0) {
      const full = p.size ? records.length >= p.size : true;
      if (full) {
        next = new URL(url);
        offset += records.length;
        next.searchParams.set(p.param, String(p.type === "offset" ? offset : page + 1));
      }
    }
    url = next;
  }
}
