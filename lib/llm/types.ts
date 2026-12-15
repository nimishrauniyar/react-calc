export type LlmCall = (o: { system: string; user: string; signal: AbortSignal; key: string }) => AsyncGenerator<string>;

export class LlmError extends Error {
  constructor(message: string, public kind: "config" | "quota" | "server" | "request" | "timeout" | "auth") {
    super(message);
    this.name = "LlmError";
  }
}
