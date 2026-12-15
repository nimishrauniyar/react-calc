export class GuardError extends Error {
  constructor(public rule: "get_only" | "host_lock" | "https_only", message: string) {
    super(message);
    this.name = "GuardError";
  }
}

export function guardRequest(method: string, url: string, baseUrl: string): URL {
  if (method.toUpperCase() !== "GET") {
    throw new GuardError("get_only", `Blocked ${method} ${url}: integrations are read-only`);
  }
  const target = new URL(url);
  const base = new URL(baseUrl);
  if (target.protocol !== "https:") {
    throw new GuardError("https_only", `Blocked ${url}: only https is allowed`);
  }
  if (target.host !== base.host) {
    throw new GuardError("host_lock", `Blocked ${url}: host ${target.host} is not ${base.host}`);
  }
  return target;
}
