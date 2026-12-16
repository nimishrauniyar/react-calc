"use client";

import NextLink from "next/link";
import { usePathname } from "next/navigation";
import type { Integration } from "@/lib/store/local";
import { statusOf } from "@/lib/store/local";
import { useSlider } from "./motion";

const STEPS = [
  { id: "source", label: "Source" },
  { id: "generate", label: "Generate" },
  { id: "review", label: "Review" },
  { id: "sandbox", label: "Sandbox" },
  { id: "production", label: "Production" },
] as const;

export function Stepper({ integration }: { integration: Integration }) {
  const path = usePathname();
  const current = STEPS.findIndex((s) => path.endsWith(`/${s.id}`));
  const st = statusOf(integration);
  const reached = (i: number) => {
    if (i <= 1) return true;
    if (i === 2) return !!integration.manifest;
    if (i === 3) return !!integration.manifest && !!integration.validation?.ok;
    return st !== "draft";
  };
  const done = (i: number) => (i === 0 ? true : i === 1 ? !!integration.generation?.finishedAt && !!integration.manifest : i === 2 ? !!integration.sandbox : i === 3 ? st !== "draft" : st === "live");
  const slider = useSlider<HTMLSpanElement>(current);
  return (
    <ol className="relative flex items-center gap-1 text-[13px]">
      {slider.box && (
        <span
          aria-hidden
          className={`btn-primary absolute top-0 bottom-0 rounded-[8px] border ${slider.box.animate ? "transition-[left,width] duration-[420ms] ease-[cubic-bezier(.3,1.25,.5,1)]" : ""}`}
          style={{ left: slider.box.left, width: slider.box.width }}
        />
      )}
      {STEPS.map((s, i) => {
        const href = i === 0 ? "/new" : `/${integration.id}/${s.id}`;
        const active = i === current;
        const body = (
          <span ref={slider.ref(i)} className={`relative flex items-center gap-2 rounded-[8px] border px-2.5 py-1 transition-colors duration-300 ${active ? "border-transparent text-white" : done(i) ? "border-line bg-panel text-ink" : "border-transparent text-faint"}`}>
            <span className={`num font-mono text-[10.5px] transition-colors duration-300 ${active ? "text-white/65" : done(i) ? "text-ok" : ""}`}>{String(i + 1).padStart(2, "0")}</span>
            {s.label}
          </span>
        );
        return (
          <li key={s.id} className="flex items-center gap-1">
            {i > 0 && (
              <span className="guide relative w-5">
                <span className={`absolute inset-0 origin-left bg-accent transition-transform duration-500 ease-out ${done(i - 1) && reached(i) ? "scale-x-100" : "scale-x-0"}`} />
              </span>
            )}
            {reached(i) && i !== 0 ? <NextLink href={href}>{body}</NextLink> : body}
          </li>
        );
      })}
    </ol>
  );
}
