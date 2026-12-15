"use client";

import { normalizeText } from "@/lib/manifest/validate";
import type { Evidence } from "@/lib/runtime/types";
import { Badge, Card, Mark } from "./ui";
import { I } from "./icons";

export type Section = { key: string; title: string; kind: string; evidence: Evidence[]; confidence?: string; note?: string; request?: string };

export function EvidencePanel({ section, docsText, docsUrl }: { section?: Section; docsText: string; docsUrl: string }) {
  const norm = normalizeText(docsText);
  return (
    <Card title="Source evidence" action={section && <Badge mono>{section.kind}</Badge>}>
      {!section ? (
        <p className="text-xs text-muted">Click a line in <span className="font-mono">manifest.json</span> to see the docs quote behind it.</p>
      ) : (
        <div className="space-y-3">
          <div>
            <div className="font-medium">{section.title}</div>
            {section.request && <div className="font-mono text-xs text-muted">{section.request}</div>}
          </div>
          {section.evidence.length === 0 && <div className="rounded-[10px] border border-warn/25 bg-warn-soft p-2.5 text-xs text-warn">No quote: the docs do not cover this. Runtime defaults apply.</div>}
          {section.evidence.map((e, i) => {
            const ok = norm.includes(normalizeText(e.quote));
            return (
              <figure key={i} className="rounded-[10px] border border-line bg-paper p-3">
                <blockquote className="border-l-2 border-accent pl-2.5 text-[13px] leading-snug">“{e.quote}”</blockquote>
                <figcaption className="mt-2 flex flex-wrap items-center gap-1.5">
                  <Mark tone={ok ? "ok" : "err"}>{ok ? "verbatim" : "not in docs"}</Mark>
                  <Badge mono>{e.location}</Badge>
                  <a href={e.url ?? docsUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-xs text-accent hover:underline"><I role="source" size={11} />source</a>
                </figcaption>
              </figure>
            );
          })}
          {section.confidence && <div className="flex items-center gap-2 text-xs text-muted">Model confidence <Badge tone={section.confidence === "high" ? "ok" : section.confidence === "medium" ? "warn" : "err"}>{section.confidence}</Badge><span className="text-faint">(shown, not scored)</span></div>}
          {section.note && <p className="text-xs text-muted">{section.note}</p>}
        </div>
      )}
    </Card>
  );
}
