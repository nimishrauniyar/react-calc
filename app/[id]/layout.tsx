"use client";

import { useParams } from "next/navigation";
import { Stepper } from "@/components/Stepper";
import { Badge, Empty } from "@/components/ui";
import { statusOf, useHydrated, useIntegration } from "@/lib/store/local";

export default function IntegrationLayout({ children }: { children: React.ReactNode }) {
  const { id } = useParams<{ id: string }>();
  const i = useIntegration(id);
  const hydrated = useHydrated();
  if (!hydrated) return null;
  if (!i) return <div className="p-8"><Empty title="Integration not found" body="It may have been deleted, or it was created in another browser. Integrations live in this browser's local storage." /></div>;
  const st = statusOf(i);
  return (
    <div>
      <header className="sticky top-0 z-10 flex items-center justify-between gap-4 overflow-x-auto border-b border-line bg-paper/90 px-8 py-2.5 backdrop-blur">
        <div className="flex items-center gap-3">
          <span className="label">Integration</span>
          <h1 className="font-display text-lg font-medium tracking-[-0.01em]">{i.app}</h1>
          <Badge tone={st === "live" ? "ok" : st === "tested" ? "accent" : "neutral"}>{st}</Badge>
        </div>
        <Stepper integration={i} />
      </header>
      <div className="px-4 py-6 sm:px-8">{children}</div>
    </div>
  );
}
