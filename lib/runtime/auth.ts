import type { ClientOptions, Manifest } from "./types";

export function authHeaders(manifest: Manifest, opts: ClientOptions, token: string | undefined): Record<string, string> {
  const a = manifest.auth;
  if (a.type === "basic") {
    if (!opts.username) return {};
    const raw = `${opts.username}:${opts.password ?? ""}`;
    return { Authorization: `Basic ${btoa(raw)}` };
  }
  if (!token) return {};
  if (a.type === "api_key") return { [a.header || "X-API-Key"]: token };
  return { Authorization: `Bearer ${token}` };
}
