"use client";

import { useSyncExternalStore } from "react";
import type { ModelKeys, ProviderId } from "../llm/keys";

export type Verdict = "unchecked" | "checking" | "ok" | "rejected" | "quota" | "unreachable" | "malformed";
type Slot = { key: string; verdict: Verdict };
type State = { gemini: Slot; groq: Slot; persist: boolean };

const SESSION = "nimish.keys.v1";
const blank = (): State => ({ gemini: { key: "", verdict: "unchecked" }, groq: { key: "", verdict: "unchecked" }, persist: false });

let state: State = blank();
let booted = false;
const subs = new Set<() => void>();

function boot() {
  if (booted || typeof window === "undefined") return;
  booted = true;
  try {
    const raw = sessionStorage.getItem(SESSION);
    if (raw) {
      const s = JSON.parse(raw) as { gemini?: string; groq?: string };
      state = { gemini: { key: s.gemini ?? "", verdict: s.gemini ? "ok" : "unchecked" }, groq: { key: s.groq ?? "", verdict: s.groq ? "ok" : "unchecked" }, persist: true };
    }
  } catch {}
}

function set(next: State) {
  state = next;
  try {
    if (state.persist) sessionStorage.setItem(SESSION, JSON.stringify({ gemini: state.gemini.verdict === "ok" ? state.gemini.key : undefined, groq: state.groq.verdict === "ok" ? state.groq.key : undefined }));
    else sessionStorage.removeItem(SESSION);
  } catch {}
  subs.forEach((f) => f());
}

const subscribe = (f: () => void) => (subs.add(f), () => subs.delete(f));
const read = () => (boot(), state);
const server = blank();

export function useModelKeys(): State {
  return useSyncExternalStore(subscribe, read, () => server);
}

export function setKey(id: ProviderId, key: string) {
  boot();
  set({ ...state, [id]: { key, verdict: "unchecked" } });
}

export function setPersist(persist: boolean) {
  boot();
  set({ ...state, persist });
}

export function forgetKeys() {
  set(blank());
}

export async function checkKey(id: ProviderId) {
  boot();
  const key = state[id].key.trim();
  if (!key) return;
  set({ ...state, [id]: { key, verdict: "checking" } });
  let verdict: Verdict = "unreachable";
  try {
    const res = await fetch("/api/keys/check", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ provider: id, key }), cache: "no-store" });
    verdict = ((await res.json()) as { verdict?: Verdict }).verdict ?? "unreachable";
  } catch {}
  if (state[id].key.trim() === key) set({ ...state, [id]: { key, verdict } });
}

/** Only keys that passed the check leave the browser. */
export function verifiedKeys(): ModelKeys {
  boot();
  const out: ModelKeys = {};
  if (state.gemini.verdict === "ok") out.gemini = state.gemini.key.trim();
  if (state.groq.verdict === "ok") out.groq = state.groq.key.trim();
  return out;
}

export const hasVerifiedKey = (s: State) => s.gemini.verdict === "ok" || s.groq.verdict === "ok";
