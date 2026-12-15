import SwaggerParser from "@apidevtools/swagger-parser";
import type { FieldInfo, OpDigest, SpecDigest } from "../types";
import { trimSpec } from "./sniff";

type S = Record<string, any>;

function flatten(schema: S | undefined, base: string, out: FieldInfo[], depth = 0, seen = new WeakSet<object>()) {
  if (!schema || typeof schema !== "object" || depth > 7 || out.length > 220) return;
  if (seen.has(schema)) return;
  seen.add(schema);
  for (const k of ["allOf", "oneOf", "anyOf"]) if (Array.isArray(schema[k])) for (const s of schema[k]) flatten(s, base, out, depth, seen);
  const isArray = schema.type === "array" || (Array.isArray(schema.type) && schema.type.includes("array")) || schema.items;
  if (isArray && schema.items) {
    flatten(schema.items, `${base}[*]`, out, depth + 1, seen);
    return;
  }
  for (const [k, v] of Object.entries((schema.properties ?? {}) as Record<string, S>)) {
    const p = `${base}.${k}`;
    const t = Array.isArray(v?.type) ? v.type.filter((x: string) => x !== "null")[0] : v?.type;
    const type = t ?? (v?.properties ? "object" : v?.items ? "array" : v?.oneOf || v?.anyOf || v?.allOf ? "union" : "any");
    if (!out.some((f) => f.path === p)) out.push({ path: p, type, ...(Array.isArray(v?.enum) ? { enum: v.enum.filter((e: unknown) => e !== null).map(String).slice(0, 12) } : {}) });
    flatten(v, p, out, depth + 1, seen);
  }
}

function clip(s: unknown, n: number): string | undefined {
  if (typeof s !== "string" || !s.trim()) return undefined;
  const t = s.replace(/\s+/g, " ").trim();
  return t.length > n ? `${t.slice(0, n)}…` : t;
}

export async function buildDigest(rawSpec: Record<string, unknown>): Promise<{ digest: SpecDigest; info: string }> {
  const trimmed = trimSpec(rawSpec);
  const api = (await (SwaggerParser.dereference as (api: unknown, opts: unknown) => Promise<unknown>)(structuredClone(trimmed), { dereference: { circular: "ignore" } })) as S;
  const servers: string[] = api.servers?.map((s: S) => s.url) ?? (api.host ? [`https://${api.host}${api.basePath ?? ""}`] : []);
  const schemes: Record<string, S> = api.components?.securitySchemes ?? api.securityDefinitions ?? {};
  const auth = Object.entries(schemes).map(([name, s]) => ({
    name,
    type: String(s.type),
    scheme: s.scheme,
    in: s.in,
    header: s.in === "header" ? s.name : undefined,
    description: clip(s.description, 600),
    scopes: Object.keys(s.flows?.authorizationCode?.scopes ?? s.flows?.clientCredentials?.scopes ?? s.scopes ?? {}).slice(0, 40),
  }));
  const ops: OpDigest[] = [];
  for (const [path, item] of Object.entries((api.paths ?? {}) as Record<string, S>)) {
    const op = item.get;
    if (!op) continue;
    const params = [...(item.parameters ?? []), ...(op.parameters ?? [])].map((p: S) => ({
      name: p.name,
      in: p.in,
      required: !!p.required,
      description: clip(p.description, 220),
    }));
    const ok = op.responses?.["200"] ?? op.responses?.["201"] ?? op.responses?.default;
    const schema = ok?.content?.["application/json"]?.schema ?? ok?.schema;
    const fields: FieldInfo[] = [];
    flatten(schema, "$", fields);
    ops.push({
      path,
      summary: clip(op.summary, 160),
      description: clip(op.description, 700),
      params,
      fields,
      statuses: Object.keys(op.responses ?? {}),
    });
  }
  const infoDesc = typeof api.info?.description === "string" ? api.info.description : "";
  return { digest: { title: api.info?.title ?? "API", servers, auth, ops }, info: infoDesc };
}

const PATH_WEIGHTS: [RegExp, number][] = [
  [/\/users?$/, 6],
  [/\/me$/, 6],
  [/member/, 5],
  [/seat|licen[cs]e/, 5],
  [/activity|audit|log/, 5],
  [/usage|metric|analytics|stats/, 5],
  [/invit/, 4],
  [/organi[sz]ation|team|workspace|account/, 3],
  [/event|session|login|meeting/, 2],
];
const SCOPE_PARAMS = /^(organization|org|org_id|user|account|account_id|workspace|team|team_id)$/i;

export function scoreOp(op: OpDigest): number {
  const path = op.path.toLowerCase();
  let score = 0;
  for (const [re, w] of PATH_WEIGHTS) if (re.test(path)) score += w;
  if (/\buser|member|people|seat/i.test(op.summary ?? "")) score += 2;
  if (/^list\b/i.test(op.summary ?? "")) score += 1;
  if (/\{[^}]+\}$/.test(op.path)) score -= 5;
  score -= 2 * (op.path.match(/\{[^}]+\}(?=\/)/g)?.length ?? 0);
  for (const p of op.params) if (p.required && p.in === "query" && !SCOPE_PARAMS.test(p.name)) score -= 3;
  if (op.fields.some((f) => /email/i.test(f.path))) score += 2;
  if (op.fields.some((f) => f.path.includes("[*]"))) score += 1;
  return score;
}

export function shortlist(digest: SpecDigest, max = 12): string[] {
  return digest.ops
    .map((op) => ({ path: op.path, score: scoreOp(op) }))
    .filter((s) => s.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, max)
    .map((s) => s.path);
}

function excerpts(text: string, keywords: RegExp, max = 6000): string {
  const paras = text.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);
  const hits = paras.filter((p) => keywords.test(p));
  let out = "";
  for (const h of hits) {
    if (out.length + h.length > max) break;
    out += `${h}\n\n`;
  }
  return out.trim();
}

export function docsTextFromDigest(digest: SpecDigest, picked: string[], info: string): string {
  const lines: string[] = [`# ${digest.title}`, "", `## Servers`, ...digest.servers.map((s) => `- ${s}`), "", "## Authentication (components.securitySchemes)"];
  for (const a of digest.auth) {
    lines.push(`### ${a.name}`, `type: ${a.type}${a.scheme ? `, scheme: ${a.scheme}` : ""}${a.header ? `, header: ${a.header}` : ""}`);
    if (a.description) lines.push(a.description);
    if (a.scopes?.length) lines.push(`scopes: ${a.scopes.join(", ")}`);
  }
  const ex = excerpts(info, /rate.?limit|429|retry|paginat|page_token|authenticat|token/i);
  if (ex) lines.push("", "## Overview excerpts (info.description)", ex);
  lines.push("", "## Candidate GET endpoints");
  for (const p of picked) {
    const op = digest.ops.find((o) => o.path === p);
    if (!op) continue;
    lines.push("", `### GET ${op.path}`, `location: paths.${op.path}.get`);
    if (op.summary) lines.push(`summary: ${op.summary}`);
    if (op.description) lines.push(`description: ${op.description}`);
    if (op.params.length) {
      lines.push("parameters:");
      for (const pr of op.params) lines.push(`- ${pr.name} (${pr.in}${pr.required ? ", required" : ""})${pr.description ? `: ${pr.description}` : ""}`);
    }
    lines.push(`responses: ${op.statuses.join(", ")}`);
    lines.push("response fields (200):");
    for (const f of op.fields.slice(0, 90)) lines.push(`- ${f.path}: ${f.type}${f.enum ? ` [${f.enum.join("|")}]` : ""}`);
  }
  return lines.join("\n");
}
