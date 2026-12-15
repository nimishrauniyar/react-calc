export type Vars = Record<string, string | undefined>;

export class MissingVarError extends Error {}

export function fill(input: string, vars: Vars): string {
  return input.replace(/\{\{\s*([\w.]+)\s*\}\}/g, (_, name: string) => {
    const v = vars[name];
    if (v === undefined) throw new MissingVarError(name);
    return encodeURIComponent(v);
  });
}

export function splitRequest(req: string): { method: string; path: string } {
  const m = /^(\w+)\s+(\S+)$/.exec(req.trim());
  if (!m) throw new Error(`Invalid request line: ${req}`);
  return { method: m[1].toUpperCase(), path: m[2] };
}
