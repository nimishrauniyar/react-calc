"use client";

import { checkKey, forgetKeys, setKey, setPersist, useModelKeys, type Verdict } from "@/lib/client/keys";
import { KEY_HINT, type ProviderId } from "@/lib/llm/keys";
import { useState } from "react";
import { Button, Card, Checkbox, Mark, type Tone } from "./ui";
import { DiffText } from "./motion";

const PROVIDERS: { id: ProviderId; name: string; role: string; getAt: string; host: string }[] = [
  { id: "gemini", name: "Gemini", role: "primary", getAt: "https://aistudio.google.com/apikey", host: "aistudio.google.com" },
  { id: "groq", name: "Groq", role: "fallback", getAt: "https://console.groq.com/keys", host: "console.groq.com" },
];

const VERDICT: Record<Verdict, { tone: Tone; word: string }> = {
  unchecked: { tone: "neutral", word: "not checked" },
  checking: { tone: "accent", word: "checking" },
  ok: { tone: "ok", word: "verified" },
  rejected: { tone: "err", word: "rejected" },
  quota: { tone: "warn", word: "out of quota" },
  unreachable: { tone: "warn", word: "no answer" },
  malformed: { tone: "err", word: "wrong format" },
};

export function ModelKeysCard({ footer }: { footer?: React.ReactNode }) {
  const s = useModelKeys();
  const [shown, setShown] = useState<ProviderId | null>(null);
  const any = !!(s.gemini.key || s.groq.key);
  return (
    <Card title="Your model key" action={any && <Button size="sm" variant="ghost" onClick={forgetKeys} className="whitespace-nowrap">Forget</Button>}>
      <div className="space-y-3">
        {PROVIDERS.map((p) => {
          const slot = s[p.id];
          const v = VERDICT[slot.verdict];
          return (
            <div key={p.id}>
              <div className="mb-1.5 flex items-center justify-between">
                <label htmlFor={`key-${p.id}`} className="text-[13px] font-medium">
                  {p.name} <span className="font-normal text-faint">{p.role}</span>
                </label>
                <Mark tone={v.tone} busy={slot.verdict === "checking"}>{v.word}</Mark>
              </div>
              <div className={`relative flex items-center gap-2 overflow-hidden rounded-[10px] border bg-panel pl-3 transition-colors duration-300 focus-within:border-accent ${slot.verdict === "ok" ? "border-ok/45" : slot.verdict === "rejected" || slot.verdict === "malformed" ? "border-err/45" : "border-line-strong"}`}>
                {slot.verdict === "checking" && <span aria-hidden className="absolute inset-x-0 bottom-0 h-px overflow-hidden"><span className="sweep block h-full w-2/5 bg-accent" /></span>}
                <input
                  id={`key-${p.id}`}
                  type={shown === p.id ? "text" : "password"}
                  value={slot.key}
                  onChange={(e) => setKey(p.id, e.target.value)}
                  onBlur={() => slot.key && slot.verdict === "unchecked" && checkKey(p.id)}
                  onKeyDown={(e) => e.key === "Enter" && checkKey(p.id)}
                  placeholder={KEY_HINT[p.id]}
                  autoComplete="off"
                  spellCheck={false}
                  className="h-9 min-w-0 flex-1 bg-transparent font-mono text-[13px] outline-none placeholder:font-sans placeholder:text-faint"
                />
                <button type="button" onClick={() => setShown(shown === p.id ? null : p.id)} className="label px-1 hover:!text-ink">{shown === p.id ? "hide" : "show"}</button>
                <button type="button" disabled={!slot.key || slot.verdict === "checking"} onClick={() => checkKey(p.id)} className="h-9 border-l border-line-strong px-3 text-[12.5px] font-medium text-ink transition-colors hover:bg-paper disabled:text-faint"><DiffText text={slot.verdict === "checking" ? "Checking" : slot.verdict === "ok" ? "Recheck" : "Check"} /></button>
              </div>
              {slot.verdict === "rejected" && <p className="mt-1 text-[11.5px] text-err">{p.name} refused this key. Copy it again from {p.host}.</p>}
              {slot.verdict === "quota" && <p className="mt-1 text-[11.5px] text-warn">The key works but is rate limited right now. It can still be used; retries back off.</p>}
              {!slot.key && <p className="mt-1 text-[11.5px] text-faint">Free key at <a href={p.getAt} target="_blank" rel="noreferrer noopener" className="text-accent hover:underline">{p.host}</a></p>}
            </div>
          );
        })}
        <label className="flex cursor-pointer items-start gap-2.5 text-[12.5px] text-muted">
          <input type="checkbox" className="sr-only" checked={s.persist} onChange={(e) => setPersist(e.target.checked)} />
          <span className="mt-px"><Checkbox on={s.persist} /></span>
          <span>Keep verified keys until this tab closes. Off by default: keys live in memory and vanish on reload.</span>
        </label>
        <div className="guide" />
        <ul className="space-y-1 text-[11.5px] text-muted">
          <li>Sent to this app&apos;s server once per generation, then to the provider. Never stored there, never logged, never in a URL.</li>
          <li>Never written to localStorage, never part of an exported integration or zip.</li>
        </ul>
        {footer}
      </div>
    </Card>
  );
}
