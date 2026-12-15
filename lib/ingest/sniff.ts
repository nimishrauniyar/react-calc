import YAML from "yaml";

export function looksLikeSpec(text: string): boolean {
  const head = text.slice(0, 4000).trimStart();
  if (head.startsWith("{")) return /"(openapi|swagger)"\s*:/.test(head);
  return /^(openapi|swagger):\s*["']?\d/m.test(head);
}

export function parseSpecText(text: string): Record<string, unknown> {
  const t = text.trimStart();
  const obj = t.startsWith("{") ? JSON.parse(t) : YAML.parse(t, { maxAliasCount: -1 });
  if (!obj || typeof obj !== "object" || !("openapi" in obj || "swagger" in obj)) throw new Error("Not an OpenAPI or Swagger document");
  return obj as Record<string, unknown>;
}

export function trimSpec(spec: Record<string, unknown>): Record<string, unknown> {
  const strip = (v: unknown, parent?: string): unknown => {
    if (Array.isArray(v)) return v.map((x) => strip(x));
    if (v && typeof v === "object") {
      const o: Record<string, unknown> = {};
      for (const [k, x] of Object.entries(v)) {
        if (parent !== "properties" && (k.startsWith("x-") || k === "examples" || k === "example")) continue;
        o[k] = strip(x, k);
      }
      return o;
    }
    return v;
  };
  const paths: Record<string, unknown> = {};
  for (const [p, item] of Object.entries((spec.paths ?? {}) as Record<string, Record<string, unknown>>)) {
    if (item?.get) paths[p] = { get: item.get, ...(item.parameters ? { parameters: item.parameters } : {}) };
  }
  const { webhooks: _w, ...rest } = spec;
  return strip({ ...rest, paths }) as Record<string, unknown>;
}
