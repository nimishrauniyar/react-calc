export type LlmCall = (o: { system: string; user: string; signal: AbortSignal }) => AsyncGenerator<string>;

export class LlmError extends Error {
  constructor(message: string, public kind: "config" | "quota" | "server" | "request" | "timeout") {
    super(message);
    this.name = "LlmError";
  }
}
