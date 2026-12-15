type Seg = { key: string } | { index: number } | { all: true };

export function parsePath(path: string): { root: "$" | "$item"; segs: Seg[] } {
  const m = /^(\$item|\$)/.exec(path.trim());
  if (!m) throw new Error(`Invalid path: ${path}`);
  const root = m[1] as "$" | "$item";
  const rest = path.trim().slice(root.length);
  const segs: Seg[] = [];
  const re = /\.([A-Za-z0-9_\-$]+)|\[(\*|\d+)\]|\["([^"]+)"\]/gy;
  let pos = 0;
  while (pos < rest.length) {
    re.lastIndex = pos;
    const t = re.exec(rest);
    if (!t) throw new Error(`Invalid path segment in ${path} at ${pos}`);
    if (t[1] !== undefined) segs.push({ key: t[1] });
    else if (t[2] === "*") segs.push({ all: true });
    else if (t[2] !== undefined) segs.push({ index: Number(t[2]) });
    else segs.push({ key: t[3] });
    pos = re.lastIndex;
  }
  return { root, segs };
}

export function queryAll(doc: unknown, path: string, item?: unknown): unknown[] {
  const { root, segs } = parsePath(path);
  let cur: unknown[] = [root === "$item" ? item : doc];
  for (const s of segs) {
    const next: unknown[] = [];
    for (const v of cur) {
      if (v == null) continue;
      if ("all" in s) {
        if (Array.isArray(v)) next.push(...v);
      } else if ("index" in s) {
        if (Array.isArray(v) && v[s.index] !== undefined) next.push(v[s.index]);
      } else if (typeof v === "object" && s.key in (v as object)) {
        next.push((v as Record<string, unknown>)[s.key]);
      }
    }
    cur = next;
  }
  return cur;
}

export function queryOne(doc: unknown, path: string, item?: unknown): unknown {
  const r = queryAll(doc, path, item);
  return r.length ? r[0] : undefined;
}
