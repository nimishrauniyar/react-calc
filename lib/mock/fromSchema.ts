import { splitRequest } from "../runtime/template";
import type { Manifest, Stream } from "../runtime/types";
import { findOp } from "../manifest/validate";
import type { FieldInfo, SpecDigest } from "../types";

type Node = { kind: "object"; props: Map<string, Node> } | { kind: "array"; item: Node } | { kind: "leaf"; type: string; enum?: string[] };

const FIRST = ["Ada", "Grace", "Alan", "Linus", "Margaret", "Ken", "Barbara", "Dennis", "Radia", "Edsger", "Frances", "Tim"];
const LAST = ["Lovelace", "Hopper", "Turing", "Torvalds", "Hamilton", "Thompson", "Liskov", "Ritchie", "Perlman", "Dijkstra", "Allen", "Lee"];

const obj = (): Node => ({ kind: "object", props: new Map() });

function tree(fields: FieldInfo[], prefix: string): Node {
  const root = obj();
  for (const f of fields) {
    if (!f.path.startsWith(prefix)) continue;
    const toks = f.path.slice(prefix.length).match(/\.[^.[]+|\[\*\]/g) ?? [];
    let node: Node = root;
    for (let i = 0; i < toks.length; i++) {
      const t = toks[i];
      if (t === "[*]") {
        if (node.kind !== "array") break;
        node = node.item;
        continue;
      }
      if (node.kind !== "object") break;
      const key = t.slice(1);
      let child = node.props.get(key);
      if (!child) {
        const last = i === toks.length - 1;
        if (toks[i + 1] === "[*]" || (last && f.type === "array")) child = { kind: "array", item: obj() };
        else if (!last || f.type === "object") child = obj();
        else child = { kind: "leaf", type: f.type, enum: f.enum };
        node.props.set(key, child);
      }
      node = child;
    }
  }
  return root;
}

export type MockOptions = { pages: Record<string, number>; perPage: number; inject429: boolean; users: number };

export function createMockFetch(manifest: Manifest, digest: SpecDigest | undefined, opts: Partial<MockOptions> = {}) {
  const o: MockOptions = { pages: {}, perPage: 8, inject429: true, users: 16, ...opts };
  const base = manifest.base_url.replace(/\/$/, "");
  const org = `${base}/organizations/ORG0001`;
  const userUri = (i: number) => `${base}/users/USR${String((i % o.users) + 1).padStart(4, "0")}`;
  const email = (i: number) => {
    if (i >= 100) return `new.hire${i - 99}@example.com`;
    const k = i % o.users;
    return `${FIRST[k % FIRST.length].toLowerCase()}.${LAST[(k * 5 + Math.floor(k / FIRST.length)) % LAST.length].toLowerCase()}${k >= FIRST.length ? k : ""}@example.com`;
  };
  const name = (i: number) => {
    const k = i % o.users;
    return `${FIRST[k % FIRST.length]} ${LAST[(k * 5) % LAST.length]}`;
  };
  let calls = 0;
  let injected = false;

  const leaf = (key: string, parent: string, n: Extract<Node, { kind: "leaf" }>, idx: number, sub: number): unknown => {
    const k = key.toLowerCase();
    if (n.enum?.length) return n.enum[(idx + sub) % n.enum.length];
    if (n.type === "integer" || n.type === "number") return (idx % 5) + 1;
    if (n.type === "boolean") return idx % 4 !== 0;
    if (n.type === "array") return [];
    if (k === "current_organization" || k === "organization") return org;
    if (parent === "user" && k === "uri") return userUri(idx);
    if (k === "user" || k === "user_uri" || k === "actor") return userUri(idx + sub);
    if (k.includes("email")) return parent === "user" || k === "email" || k === "user_email" ? email(idx + (k === "user_email" ? sub : 0)) : `guest${idx}@example.org`;
    if (k === "name" || k.endsWith("_name") || k === "display_name") return k === "user_name" ? name(idx + sub) : parent === "user" || parent === "resource" ? name(idx) : `Item ${idx + 1}`;
    if (k.endsWith("_at") || k.endsWith("_time") || k === "timestamp" || k === "date") return new Date(Date.UTC(2026, 10, 1 + ((idx * 3 + sub) % 28), 9 + (idx % 8))).toISOString();
    if (k === "uri" || k.endsWith("_url") || k === "url" || k === "href") return `${base}/${parent || "items"}/${String(idx + 1).padStart(4, "0")}`;
    if (k === "id" || k.endsWith("_id") || k === "uuid") return `id_${idx + 1}`;
    return `${k}-${idx + 1}`;
  };

  const build = (n: Node, idx: number, key = "", parent = "", sub = 0): unknown => {
    if (n.kind === "leaf") return leaf(key, parent, n, idx, sub);
    if (n.kind === "array") return [0, 1].slice(0, key === "event_memberships" ? 1 + (idx % 2) : 2).map((s) => build(n.item, idx, key, key, s));
    const out: Record<string, unknown> = {};
    for (const [k, v] of n.props) out[k] = build(v, idx, k, key, sub);
    return out;
  };

  const setAt = (obj: Record<string, unknown>, path: string, value: unknown) => {
    const keys = path.replace(/^\$\.?/, "").split(".").filter(Boolean);
    let cur = obj;
    keys.forEach((k, i) => {
      if (i === keys.length - 1) cur[k] = value;
      else cur = (cur[k] ??= {}) as Record<string, unknown>;
    });
  };

  const fieldsFor = (stream: Stream | undefined, path: string): FieldInfo[] => {
    if (digest) return findOp(digest, `GET ${path}`)?.fields ?? [];
    if (!stream) return [];
    const rec = stream.records.replace(/\[\*\]$/, "");
    const item = stream.explode ? `${rec}[*]${stream.explode.slice(1).replace(/\[\*\]$/, "")}` : "";
    const fs: FieldInfo[] = [{ path: rec, type: "array" }];
    if (item) fs.push({ path: item, type: "array" });
    for (const f of stream.map) if (f.path) fs.push({ path: f.path.startsWith("$item") ? `${item}[*]${f.path.slice(5)}` : `${rec}[*]${f.path.slice(1)}`, type: "string" });
    return fs;
  };

  const routeOf = (reqPath: string, req: string) => {
    const tpl = splitRequest(req).path.replace(/\{\{[^}]+\}\}/g, "[^/]+");
    return new RegExp(`^${tpl.replace(/[.]/g, "\\.")}$`).test(reqPath);
  };

  return async function mockFetch(input: RequestInfo | URL): Promise<Response> {
    calls++;
    const url = new URL(typeof input === "string" ? input : input instanceof URL ? input : input.url);
    if (o.inject429 && !injected && calls === 3) {
      injected = true;
      return new Response(JSON.stringify({ title: "Too Many Requests" }), { status: 429, headers: { "Content-Type": "application/json", "Retry-After": "1" } });
    }
    const boot = manifest.bootstrap.find((b) => routeOf(url.pathname, b.request));
    if (boot) {
      const body: Record<string, unknown> = {};
      const fields = digest ? fieldsFor(undefined, splitRequest(boot.request).path.replace(/\{\{[^}]+\}\}/g, "{x}")) : [];
      Object.assign(body, build(tree(fields, "$"), 0) as object);
      for (const x of boot.extract) setAt(body, x.path, x.transform === "last_segment" || /org/i.test(x.name) ? org : `${base}/${x.name}/0001`);
      return json(body);
    }
    const stream = manifest.streams.find((s) => routeOf(url.pathname, s.request));
    if (!stream) return json({ title: "Not Found", path: url.pathname }, 404);
    const fields = fieldsFor(stream, digest ? (findOp(digest, stream.request)?.path ?? url.pathname) : url.pathname);
    const rec = stream.records.replace(/\[\*\]$/, "");
    const recTree = tree(fields, `${rec}[*]`);
    const totalPages = o.pages[stream.id] ?? (stream.entity === "users" ? 2 : 2);
    const p = stream.pagination;
    let page = 0;
    if (p.param) {
      const v = url.searchParams.get(p.param);
      if (v) page = p.type === "cursor" ? Number(v.replace(/^p/, "")) : p.type === "offset" ? Math.floor(Number(v) / o.perPage) : Number(v) - 1;
    }
    const perPage = stream.id.includes("invit") ? Math.max(2, Math.floor(o.perPage / 2)) : o.perPage;
    const offset = stream.entity === "users" && stream.id.includes("invit") ? 100 : 0;
    const records = Array.from({ length: perPage }, (_, i) => build(recTree, offset + page * perPage + i));
    const body: Record<string, unknown> = {};
    setAt(body, rec, records);
    const hasNext = page + 1 < totalPages;
    const headers: Record<string, string> = {};
    if (p.next) {
      if (p.type === "cursor") setAt(body, p.next, hasNext ? `p${page + 1}` : null);
      if (p.type === "next_url") {
        const n = new URL(url);
        n.searchParams.set(p.param ?? "page_token", `p${page + 1}`);
        setAt(body, p.next, hasNext ? n.toString() : null);
      }
    }
    if (p.type === "link_header" && hasNext) {
      const n = new URL(url);
      n.searchParams.set("page", String(page + 2));
      headers.Link = `<${n.toString()}>; rel="next"`;
    }
    if ((p.type === "offset" || p.type === "page") && !hasNext) setAt(body, rec, records.slice(0, Math.max(1, Math.floor(perPage / 2))));
    return json(body, 200, headers);
  };
}

function json(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", ...headers } });
}
