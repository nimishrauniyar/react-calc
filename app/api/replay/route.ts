import { manifestHash } from "@/lib/codegen/hash";
import { RUNTIME_HASH } from "@/lib/codegen/runtime-source.generated";
import { ManifestSchema } from "@/lib/manifest/schema";
import { replay, type Fixture } from "@/lib/replay/replay";
import type { Manifest } from "@/lib/runtime/types";
import { sign } from "@/lib/sign";
import { bad } from "@/lib/sse";

export const runtime = "nodejs";

export async function POST(req: Request) {
  const b = (await req.json().catch(() => null)) as { manifest?: unknown; fixtures?: Fixture[]; expected?: { users: number; usage: number; since?: string } } | null;
  const parsed = ManifestSchema.safeParse(b?.manifest);
  if (!parsed.success) return bad("manifest is not valid");
  if (!Array.isArray(b?.fixtures) || !b.fixtures.length) return bad("fixtures are required: run the sandbox first");
  const m = parsed.data as Manifest;
  const r = await replay(m, b.fixtures, b.expected);
  const report = {
    app: m.app,
    manifestHash: manifestHash(m),
    runtimeHash: RUNTIME_HASH,
    passed: r.passed,
    checks: r.checks,
    fixtures: b.fixtures.length,
    users: r.users.length,
    usage: r.usage.length,
    at: new Date().toISOString(),
  };
  return Response.json({ report, signature: sign(report) });
}
