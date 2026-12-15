import type { Manifest, Stream } from "../runtime/types";
import type { OpDigest, SpecDigest, Validation, ValidationIssue } from "../types";
import { CANONICAL_USAGE_FIELDS, CANONICAL_USER_FIELDS, ManifestSchema } from "./schema";

export function normalizeText(s: string): string {
  return s
    .toLowerCase()
    .replace(/[\u2018\u2019\u201c\u201d]/g, "'")
    .replace(/[`*_>#|\[\]()"'\\]/g, " ")
    .replace(/<\/?[a-z][^>]*>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function normPath(p: string): string {
  return p.replace(/\{\{[^}]+\}\}/g, "{}").replace(/\{[^}]+\}/g, "{}").replace(/\/:[A-Za-z_]+/g, "/{}").replace(/\/$/, "");
}

function pathOf(req: string): string {
  return req.replace(/^GET\s+/, "").split("?")[0];
}

function join(base: string, rel: string): string {
  return base + rel.replace(/^\$(item)?/, "");
}

function vars(s: string): string[] {
  return [...s.matchAll(/\{\{\s*([\w.]+)\s*\}\}/g)].map((m) => m[1]);
}

export function findOp(digest: SpecDigest, req: string): OpDigest | undefined {
  const want = normPath(pathOf(req));
  return digest.ops.find((o) => normPath(o.path) === want);
}

export function validateManifest(raw: unknown, ctx: { digest?: SpecDigest; docsText: string }): { manifest: Manifest | null; validation: Validation } {
  const errors: ValidationIssue[] = [];
  const warnings: ValidationIssue[] = [];
  const facts = { endpoints: 0, endpointsVerified: 0, fieldsChecked: 0, fieldsVerified: 0, evidenceTotal: 0, evidenceVerified: 0 };

  const parsed = ManifestSchema.safeParse(raw);
  if (!parsed.success) {
    for (const i of parsed.error.issues.slice(0, 25)) errors.push({ path: i.path.join(".") || "(root)", message: i.message });
    return { manifest: null, validation: { ok: false, errors, warnings, facts } };
  }
  const m = parsed.data as Manifest;
  const { digest } = ctx;
  const docsNorm = normalizeText(ctx.docsText);
  const docsPaths = normalizeText(ctx.docsText.replace(/\{[^}]+\}/g, "{}").replace(/\/:[A-Za-z_]+/g, "/{}"));

  if (digest?.servers.length) {
    const hosts = digest.servers.map((s) => {
      try {
        return new URL(s).host;
      } catch {
        return "";
      }
    });
    if (!hosts.includes(new URL(m.base_url).host)) errors.push({ path: "base_url", message: `host must be one of the spec servers: ${digest.servers.join(", ")}` });
  }

  const defined = new Set<string>(["since"]);
  for (const b of m.bootstrap) for (const x of b.extract) defined.add(`bootstrap.${x.name}`);

  const checkEvidence = (where: string, list: { quote: string; location: string }[]) => {
    for (const [i, e] of list.entries()) {
      facts.evidenceTotal++;
      const q = normalizeText(e.quote);
      if (q.length >= 8 && docsNorm.includes(q)) facts.evidenceVerified++;
      else errors.push({ path: `${where}.evidence[${i}]`, message: `quote not found verbatim in the docs: "${e.quote.slice(0, 80)}"` });
      if (digest && e.location.startsWith("paths.")) {
        const p = e.location.replace(/^paths\./, "").replace(/\.get$/, "");
        if (!digest.ops.some((o) => o.path === p)) warnings.push({ path: `${where}.evidence[${i}].location`, message: `location ${e.location} is not a GET operation in the spec` });
      }
    }
  };

  const checkField = (where: string, op: OpDigest | undefined, full: string, want?: "array") => {
    if (!op) return;
    facts.fieldsChecked++;
    const f = op.fields.find((x) => x.path === full || x.path === full.replace(/\[\*\]$/, ""));
    if (!f) {
      errors.push({ path: where, message: `${full} does not exist in the ${op.path} response schema` });
      return;
    }
    if (want === "array" && f.type !== "array") errors.push({ path: where, message: `${full} is ${f.type}, expected an array` });
    else facts.fieldsVerified++;
  };

  const checkEndpoint = (where: string, req: string): OpDigest | undefined => {
    facts.endpoints++;
    for (const v of vars(req)) if (!defined.has(v)) errors.push({ path: `${where}.request`, message: `{{${v}}} is not defined by any bootstrap extract` });
    if (digest) {
      const op = findOp(digest, req);
      if (!op) {
        errors.push({ path: `${where}.request`, message: `${pathOf(req)} is not a GET operation in the spec` });
        return undefined;
      }
      facts.endpointsVerified++;
      return op;
    }
    const p = normalizeText(normPath(pathOf(req)));
    if (docsPaths.includes(p)) facts.endpointsVerified++;
    else errors.push({ path: `${where}.request`, message: `${pathOf(req)} does not appear in the docs` });
    return undefined;
  };

  checkEvidence("auth", m.auth.evidence);
  checkEvidence("rate_limit", m.rate_limit.evidence);
  if (!m.rate_limit.evidence.length) warnings.push({ path: "rate_limit", message: "no rate-limit evidence in the docs; using defaults" });

  m.bootstrap.forEach((b, i) => {
    const where = `bootstrap[${i}]`;
    const op = checkEndpoint(where, b.request);
    checkEvidence(where, b.evidence);
    b.extract.forEach((x, j) => checkField(`${where}.extract[${j}]`, op, x.path));
  });

  const ids = new Set<string>();
  m.streams.forEach((s: Stream, i) => {
    const where = `streams[${i}]`;
    if (ids.has(s.id)) errors.push({ path: `${where}.id`, message: `duplicate stream id ${s.id}` });
    ids.add(s.id);
    const op = checkEndpoint(where, s.request);
    checkEvidence(where, s.evidence);
    const recBase = s.records.endsWith("[*]") ? s.records : `${s.records}[*]`;
    checkField(`${where}.records`, op, recBase.replace(/\[\*\]$/, ""), "array");
    const itemBase = s.explode ? join(recBase, s.explode) : undefined;
    if (s.explode) checkField(`${where}.explode`, op, itemBase!.replace(/\[\*\]$/, ""), "array");

    for (const p of s.params) {
      for (const v of vars(p.value)) if (!defined.has(v)) errors.push({ path: `${where}.params.${p.name}`, message: `{{${v}}} is not defined` });
      if (op && !op.params.some((x) => x.name === p.name)) errors.push({ path: `${where}.params.${p.name}`, message: `${op.path} has no parameter named ${p.name}` });
    }
    if (op) for (const rp of op.params.filter((x) => x.required && x.in === "query")) if (!s.params.some((p) => p.name === rp.name)) errors.push({ path: `${where}.params`, message: `required query parameter ${rp.name} is missing` });

    const pg = s.pagination;
    if ((pg.type === "cursor" && (!pg.next || !pg.param)) || (pg.type === "next_url" && !pg.next) || ((pg.type === "offset" || pg.type === "page") && !pg.param)) {
      errors.push({ path: `${where}.pagination`, message: `${pg.type} pagination needs ${pg.type === "next_url" ? "next" : pg.type === "cursor" ? "next and param" : "param"}` });
    }
    if (pg.next) checkField(`${where}.pagination.next`, op, pg.next);
    if (op && pg.param && !op.params.some((x) => x.name === pg.param)) errors.push({ path: `${where}.pagination.param`, message: `${op.path} has no parameter named ${pg.param}` });
    if (op && pg.size_param && !op.params.some((x) => x.name === pg.size_param)) errors.push({ path: `${where}.pagination.size_param`, message: `${op.path} has no parameter named ${pg.size_param}` });

    const allowed: readonly string[] = s.entity === "users" ? CANONICAL_USER_FIELDS : CANONICAL_USAGE_FIELDS;
    const required = s.entity === "users" ? ["external_id", "email"] : ["user_ref", "metric", "timestamp"];
    for (const r of required) if (!s.map.some((f) => f.field === r)) errors.push({ path: `${where}.map`, message: `missing required canonical field ${r}` });
    s.map.forEach((f, j) => {
      const fw = `${where}.map[${j}]`;
      if (!allowed.includes(f.field)) errors.push({ path: fw, message: `${f.field} is not a canonical ${s.entity} field (${allowed.join(", ")})` });
      if (f.path) {
        if (f.path.startsWith("$item") && !itemBase) errors.push({ path: fw, message: "$item paths need an explode path" });
        else checkField(fw, op, f.path.startsWith("$item") ? join(itemBase!, f.path) : join(recBase, f.path));
      }
      if (f.field === "status") {
        for (const e of f.enum_map ?? []) if (!["active", "pending", "inactive"].includes(e.to)) errors.push({ path: fw, message: `status can only map to active, pending or inactive (got ${e.to})` });
        if (f.const && !["active", "pending", "inactive"].includes(f.const)) errors.push({ path: fw, message: `status const must be active, pending or inactive` });
      }
      if (f.field === "value" && f.const !== undefined && !Number.isFinite(Number(f.const))) errors.push({ path: fw, message: "value const must be numeric" });
    });
  });

  if (!m.streams.some((s) => s.entity === "users")) errors.push({ path: "streams", message: "at least one users stream is required" });
  if (!m.streams.some((s) => s.entity === "usage") && !m.gaps.some((g) => /usage/i.test(g.field))) {
    errors.push({ path: "gaps", message: "no usage stream: record a gap for usage with a suggested derived metric" });
  }
  if (!m.streams.some((s) => s.entity === "users" && s.map.some((f) => f.field === "last_active_at")) && !m.gaps.some((g) => g.field === "last_active_at")) {
    warnings.push({ path: "gaps", message: "last_active_at is not mapped and not recorded as a gap" });
  }

  return { manifest: m, validation: { ok: errors.length === 0, errors, warnings, facts } };
}
