import type { Manifest } from "../runtime/types";
import type { Confidence, Validation } from "../types";

export function computeConfidence(v: Validation, m: Manifest | null, o: { rejections: number; attempts: number; structural: boolean }): Confidence {
  const f = v.facts;
  const ratio = (a: number, b: number) => (b ? a / b : 0);
  const reasons: string[] = [];
  let score = 0;
  score += 30 * ratio(f.endpointsVerified, f.endpoints);
  reasons.push(`${f.endpointsVerified}/${f.endpoints} endpoints exist in the ${o.structural ? "spec" : "docs"}`);
  if (o.structural) {
    score += 25 * ratio(f.fieldsVerified, f.fieldsChecked);
    reasons.push(`${f.fieldsVerified}/${f.fieldsChecked} field paths resolve against response schemas`);
  } else {
    reasons.push("field paths could not be checked (no OpenAPI schema)");
  }
  score += 25 * ratio(f.evidenceVerified, f.evidenceTotal);
  reasons.push(`${f.evidenceVerified}/${f.evidenceTotal} evidence quotes found verbatim`);
  score += 20;
  const rej = Math.min(15, o.rejections * 5);
  if (rej) reasons.push(`-${rej}: validator rejected ${o.rejections} earlier draft${o.rejections > 1 ? "s" : ""}`);
  const gaps = Math.min(10, (m?.gaps.length ?? 0) * 3);
  if (gaps) reasons.push(`-${gaps}: ${m!.gaps.length} gap${m!.gaps.length > 1 ? "s" : ""} recorded`);
  score -= rej + gaps;
  if (!v.ok) {
    score = Math.min(score, 40);
    reasons.push("capped at 40: validation has errors");
  }
  if (!o.structural) score = Math.min(score, 70);
  const s = Math.max(0, Math.round(score));
  return { score: s, label: s >= 80 ? "high" : s >= 60 ? "medium" : "low", reasons };
}
