import { bundle } from "@/lib/codegen/bundle";
import { ManifestSchema } from "@/lib/manifest/schema";
import type { Manifest } from "@/lib/runtime/types";
import { bad } from "@/lib/sse";

export const runtime = "nodejs";

export async function POST(req: Request) {
  const b = (await req.json().catch(() => null)) as { manifest?: unknown } | null;
  const parsed = ManifestSchema.safeParse(b?.manifest);
  if (!parsed.success) return bad("manifest is not valid");
  return Response.json(bundle(parsed.data as Manifest));
}
