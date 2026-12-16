"use client";

import NextLink from "next/link";
import { usePathname } from "next/navigation";
import { statusOf, useHydrated, useIntegrations } from "@/lib/store/local";
import { Dot } from "./ui";
import { I, type IconRole } from "./icons";

export function Sidebar() {
  const list = useIntegrations();
  const hydrated = useHydrated();
  const path = usePathname();
  const row = (active: boolean) =>
    `flex items-center gap-2 rounded-[8px] border px-2.5 py-1.5 text-[13.5px] transition-colors ${active ? "border-line bg-panel text-ink" : "border-transparent text-muted hover:bg-sunk hover:text-ink"}`;
  const nav = (href: string, label: string, role: IconRole, active: boolean) => (
    <NextLink href={href} className={row(active)}>
      <I role={role} size={15} />
      {label}
    </NextLink>
  );
  return (
    <>
    <header className="flex items-center gap-4 border-b border-line bg-paper px-4 py-2.5 md:hidden">
      <span className="font-display text-[15px] font-medium">Integration Builder</span>
      <NextLink href="/" className="ml-auto text-[13px] text-muted hover:text-ink">Integrations</NextLink>
      <NextLink href="/new" className="text-[13px] text-muted hover:text-ink">New</NextLink>
      <NextLink href="/guardrails" className="text-[13px] text-muted hover:text-ink">Guardrails</NextLink>
    </header>
    <aside className="sticky top-0 hidden h-screen w-60 shrink-0 flex-col md:flex border-r border-line bg-paper px-3 py-4">
      <div className="mb-6 flex items-center gap-2.5 px-2">
        <svg viewBox="0 0 28 28" className="size-7" aria-hidden>
          <rect x="0.5" y="0.5" width="27" height="27" rx="7.5" fill="none" stroke="var(--color-ink)" />
          <path d="M8 10h12M8 14h8M8 18h5" stroke="var(--color-ink)" strokeLinecap="round" />
          <rect x="17" y="16" width="4" height="4" fill="var(--color-accent)" />
        </svg>
        <div className="leading-tight">
          <div className="font-display text-[15px] font-medium tracking-[-0.01em]">Integration Builder</div>
          <div className="label mt-0.5 !text-[9.5px]">CloudEagle prototype</div>
        </div>
      </div>
      <nav className="space-y-0.5">
        {nav("/", "Integrations", "home", path === "/")}
        {nav("/new", "New integration", "create", path === "/new")}
        {nav("/guardrails", "Guardrails", "guardrails", path === "/guardrails")}
      </nav>
      <div className="mt-7 mb-2 flex items-center gap-2 px-2.5">
        <span className="label">Saved</span>
        <span className="guide flex-1" />
        {hydrated && <span className="label num">{String(list.length).padStart(2, "0")}</span>}
      </div>
      <div className="flex-1 space-y-0.5 overflow-y-auto">
        {hydrated && list.length === 0 && <div className="px-2.5 text-xs text-faint">Nothing yet</div>}
        {list.map((i) => (
          <NextLink key={i.id} href={`/${i.id}/${i.manifest ? "review" : "generate"}`} className={row(path.startsWith(`/${i.id}`))}>
            <Dot status={statusOf(i)} />
            <span className="truncate">{i.app}</span>
            <span className="label ml-auto !text-[9.5px]">{statusOf(i)}</span>
          </NextLink>
        ))}
      </div>
      <NextLink href="/guardrails" className="mt-3 flex gap-2 rounded-[10px] border border-dashed border-line-strong p-2.5 text-[11.5px] leading-snug text-muted transition-colors hover:border-ink">
        <I role="readOnly" size={14} className="mt-px text-ok" />
        <span>Read-only. Generated integrations can only send GET requests to the documented host.</span>
      </NextLink>
    </aside>
    </>
  );
}
