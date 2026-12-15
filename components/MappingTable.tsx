"use client";

import { useEffect, useState } from "react";
import type { FieldMap, Manifest } from "@/lib/runtime/types";
import { Badge, Button, Card } from "./ui";
import { I } from "./icons";

export function MappingTable({ manifest, onSave, saving }: { manifest: Manifest; onSave: (m: Manifest) => void; saving: boolean }) {
  const [draft, setDraft] = useState(manifest);
  const [editing, setEditing] = useState(false);
  useEffect(() => setDraft(manifest), [manifest]);
  const dirty = JSON.stringify(draft) !== JSON.stringify(manifest);

  const set = (si: number, fi: number, patch: Partial<FieldMap>) =>
    setDraft((d) => ({ ...d, streams: d.streams.map((s, i) => (i !== si ? s : { ...s, map: s.map.map((f, j) => (j !== fi ? f : { ...f, ...patch })) })) }));

  return (
    <Card
      title="Field mapping"
      pad={false}
      action={
        editing ? (
          <div className="flex gap-1.5">
            <Button size="sm" variant="ghost" onClick={() => { setDraft(manifest); setEditing(false); }}>Cancel</Button>
            <Button size="sm" variant="primary" disabled={!dirty || saving} onClick={() => { onSave(draft); setEditing(false); }}>{saving ? "Validating…" : "Save and revalidate"}</Button>
          </div>
        ) : (
          <Button size="sm" variant="ghost" onClick={() => setEditing(true)}><I role="editMapping" size={12} /> Edit mapping</Button>
        )
      }
    >
      <table className="w-full text-[12px]">
        <thead>
          <tr className="label border-b border-line text-left">
            <th className="px-4 py-2 font-medium">Canonical field</th>
            <th className="px-2 py-2 font-medium" />
            <th className="px-4 py-2 font-medium">Source</th>
          </tr>
        </thead>
        <tbody>
          {draft.streams.map((s, si) => (
            <FragmentRows key={s.id} title={`${s.id}`} sub={`${s.entity} · ${s.request}${s.explode ? ` · explode ${s.explode}` : ""}`}>
              {s.map.map((f, fi) => (
                <tr key={fi} className="border-b border-line/70 last:border-0">
                  <td className="px-4 py-1.5 font-mono text-ink">{f.field}</td>
                  <td className="px-2 text-faint">←</td>
                  <td className="px-4 py-1.5">
                    {editing ? (
                      <input
                        value={f.const !== undefined ? `const:${f.const}` : f.path ?? ""}
                        onChange={(e) => {
                          const v = e.target.value;
                          set(si, fi, v.startsWith("const:") ? { const: v.slice(6), path: undefined } : { path: v, const: undefined });
                        }}
                        className="w-full rounded border border-line-strong bg-panel px-1.5 py-0.5 font-mono outline-none focus:border-accent"
                      />
                    ) : f.const !== undefined ? (
                      <Badge mono>const: {f.const}</Badge>
                    ) : (
                      <span className="font-mono text-muted">{f.path}</span>
                    )}
                    {f.enum_map?.length ? <div className="mt-0.5 font-mono text-[11px] text-faint">{f.enum_map.map((e) => `${e.from}→${e.to}`).join("  ")}</div> : null}
                  </td>
                </tr>
              ))}
            </FragmentRows>
          ))}
        </tbody>
      </table>
      {editing && <p className="border-t border-line px-4 py-2 text-[11px] text-muted">Paths start with <span className="font-mono">$.</span> (record) or <span className="font-mono">$item.</span> (exploded item). Prefix with <span className="font-mono">const:</span> for a fixed value. Saving revalidates against the spec and resets the sandbox.</p>}
    </Card>
  );
}

function FragmentRows({ title, sub, children }: { title: string; sub: string; children: React.ReactNode }) {
  return (
    <>
      <tr className="bg-paper">
        <td colSpan={3} className="px-4 py-1.5">
          <span className="font-mono text-[12px] font-semibold">{title}</span> <span className="font-mono text-[11px] text-faint">{sub}</span>
        </td>
      </tr>
      {children}
    </>
  );
}
