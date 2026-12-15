"use client";

import { useSyncExternalStore } from "react";
import type { Fixture } from "../replay/replay";
import type { Manifest, Stats, UsageEvent, User } from "../runtime/types";
import type { Confidence, DocsBundle, SourceInput, SpecDigest, Step, Validation } from "../types";

export type Guardrail = { id: string; label: string; passed: boolean; detail: string };
export type Check = { id: string; label: string; passed: boolean; detail: string; required: boolean };
export type ReplayReport = { app: string; manifestHash: string; runtimeHash: string; passed: boolean; checks: Check[]; fixtures: number; users: number; usage: number; at: string };
export type ReqRow = { method: string; path: string; status: number; ms: number; attempt: number };
export type Failure = { message: string; hint?: string; status?: number } | null;

export type RunRecord = {
  stage: "sandbox" | "production";
  mode: "mock" | "live";
  at: string;
  stats: Stats;
  guardrails: Guardrail[];
  counts: { users: number; usage: number };
  failure: Failure;
  manifestHash: string;
  runtimeHash: string;
  since: string;
  token?: string | null;
  approver?: string;
  requests: ReqRow[];
  preview: { users: User[]; usage: UsageEvent[] };
};

export type Integration = {
  id: string;
  app: string;
  createdAt: string;
  updatedAt: string;
  source: SourceInput | { kind: "spec"; name: string; specText?: string };
  options: string[];
  fixture?: boolean;
  generation?: {
    steps: Step[];
    provider?: string;
    model?: string;
    providerNote?: string;
    attempts: number;
    rejections: number;
    docs?: Omit<DocsBundle, "docsText"> & { docsChars: number };
    startedAt: string;
    finishedAt?: string;
    error?: { message: string; hint?: string; key?: boolean };
    raw?: string;
  };
  manifest?: Manifest | null;
  manifestHash?: string;
  runtimeHash?: string;
  validation?: Validation;
  confidence?: Confidence;
  digest?: SpecDigest;
  docsText?: string;
  acceptedGaps?: string[];
  sandbox?: RunRecord & { fixtures: Fixture[]; replay?: { report: ReplayReport; signature: string } };
  production?: RunRecord;
};

export type Status = "draft" | "tested" | "live";

export function statusOf(i: Integration): Status {
  if (i.production && !i.production.failure && i.production.mode === "live" && i.production.manifestHash === i.manifestHash) return "live";
  if (i.sandbox?.replay?.report.passed && i.sandbox.replay.report.manifestHash === i.manifestHash) return "tested";
  return "draft";
}

const KEY = "nimish.integrations.v1";
let cache: Integration[] | null = null;
const listeners = new Set<() => void>();
const EMPTY: Integration[] = [];

function load(): Integration[] {
  if (cache) return cache;
  try {
    cache = JSON.parse(localStorage.getItem(KEY) ?? "[]");
  } catch {
    cache = [];
  }
  return cache!;
}

function persist(next: Integration[]) {
  cache = next;
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    const slim = next.map((i) => ({ ...i, source: i.source.kind === "spec" ? { kind: "spec" as const, name: i.source.name } : i.source }));
    try {
      localStorage.setItem(KEY, JSON.stringify(slim));
    } catch {
      console.warn("localStorage is full; changes are kept for this tab only");
    }
  }
  listeners.forEach((l) => l());
}

function subscribe(l: () => void) {
  listeners.add(l);
  const onStorage = (e: StorageEvent) => {
    if (e.key === KEY) {
      cache = null;
      l();
    }
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(l);
    window.removeEventListener("storage", onStorage);
  };
}

export function useIntegrations(): Integration[] {
  return useSyncExternalStore(subscribe, load, () => EMPTY);
}

export function useIntegration(id: string): Integration | undefined {
  return useIntegrations().find((i) => i.id === id);
}

export function useHydrated(): boolean {
  return useSyncExternalStore(subscribe, () => true, () => false);
}

export function getIntegration(id: string): Integration | undefined {
  return load().find((i) => i.id === id);
}

export function createIntegration(i: Omit<Integration, "id" | "createdAt" | "updatedAt">): Integration {
  const now = new Date().toISOString();
  const rec: Integration = { ...i, id: Math.random().toString(36).slice(2, 10), createdAt: now, updatedAt: now };
  persist([rec, ...load()]);
  return rec;
}

export function updateIntegration(id: string, patch: Partial<Integration> | ((i: Integration) => Partial<Integration>)) {
  persist(load().map((i) => (i.id === id ? { ...i, ...(typeof patch === "function" ? patch(i) : patch), updatedAt: new Date().toISOString() } : i)));
}

export function deleteIntegration(id: string) {
  persist(load().filter((i) => i.id !== id));
}
