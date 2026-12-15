import { manifestHash } from "@/lib/codegen/hash";
import { computeConfidence } from "@/lib/manifest/confidence";
import { validateManifest } from "@/lib/manifest/validate";
import { bad } from "@/lib/sse";
import type { SpecDigest } from "@/lib/types";

export const runtime = "nodejs";

export async function POST(req: Request) {
  const b = (await req.json().catch(() => null)) as { manifest?: unknown; digest?: SpecDigest; docsText?: string; rejections?: number } | null;
  if (!b?.manifest || typeof b.docsText !== "string") return bad("manifest and docsText are required");
  const { manifest, validation } = validateManifest(b.manifest, { digest: b.digest, docsText: b.docsText });
  const confidence = computeConfidence(validation, manifest, { rejections: b.rejections ?? 0, attempts: 1, structural: !!b.digest });
  return Response.json({ ok: validation.ok, validation, confidence, manifestHash: manifest ? manifestHash(manifest) : undefined });
}
