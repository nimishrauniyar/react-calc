"use client";

import NextLink from "next/link";
import { useRouter } from "next/navigation";
import { Badge, Button, Dot, Empty, PageTitle } from "@/components/ui";
import { deleteIntegration, statusOf, useHydrated, useIntegrations } from "@/lib/store/local";

export default function Home() {
  const list = useIntegrations();
  const hydrated = useHydrated();
  const router = useRouter();
  return (
    <div className="mx-auto max-w-5xl px-8 py-8">
      <div className="mb-6 flex items-end justify-between">
        <PageTitle eyebrow="Workspace" title="Integrations">Each one is a validated manifest run by the same hand-written runtime, from sandbox to download.</PageTitle>
        <Button variant="primary" onClick={() => router.push("/new")}>
          New integration
        </Button>
      </div>
      {hydrated && list.length === 0 && (
        <Empty
          title="No integrations yet"
          body="Paste an API docs URL or upload an OpenAPI file. Calendly is pre-filled so you can see the whole flow without a key."
          action={
            <Button variant="primary" onClick={() => router.push("/new")}>
              Start with Calendly
            </Button>
          }
        />
      )}
      <div className="grid gap-2">
        {list.map((i) => {
          const st = statusOf(i);
          return (
            <div key={i.id} className="flex items-center gap-4 rounded-[14px] border border-line bg-panel px-4 py-3 transition-colors hover:border-line-strong">
              <Dot status={st} />
              <div className="min-w-0 flex-1">
                <NextLink href={`/${i.id}/${i.manifest ? "review" : "generate"}`} className="font-medium hover:underline">
                  {i.app}
                </NextLink>
                <div className="truncate font-mono text-xs text-faint">{i.source.kind === "url" ? i.source.url : `upload: ${i.source.name}`}</div>
              </div>
              {i.confidence && <Badge tone={i.confidence.label === "high" ? "ok" : i.confidence.label === "medium" ? "warn" : "err"}>confidence {i.confidence.score}</Badge>}
              <Badge tone={st === "live" ? "ok" : st === "tested" ? "accent" : "neutral"}>{st}</Badge>
              <span className="w-28 text-right text-xs text-faint">{new Date(i.updatedAt).toLocaleString(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" })}</span>
              <Button variant="ghost" size="sm" onClick={() => confirm(`Delete ${i.app}?`) && deleteIntegration(i.id)}>
                Delete
              </Button>
            </div>
          );
        })}
      </div>
    </div>
  );
}
