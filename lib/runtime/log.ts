import { maskDeep } from "./mask";
import type { LogEvent, LogLevel } from "./types";

export type Logger = (level: LogLevel, event: string, fields?: Record<string, unknown>) => void;

export function createLogger(sink: ((e: LogEvent) => void) | undefined, secrets: () => string[]): Logger {
  const out = sink ?? ((e: LogEvent) => console.log(JSON.stringify(e)));
  return (level, event, fields = {}) => {
    out(maskDeep({ ts: new Date().toISOString(), level, event, ...fields }, secrets()));
  };
}
