import type { Manifest } from "./runtime/types";

export type FieldInfo = { path: string; type: string; enum?: string[] };

export type OpDigest = {
  path: string;
  summary?: string;
  description?: string;
  params: { name: string; in: string; required: boolean; description?: string }[];
  fields: FieldInfo[];
  statuses: string[];
};

export type SpecDigest = {
  title: string;
  servers: string[];
  auth: { name: string; type: string; scheme?: string; in?: string; header?: string; description?: string; scopes?: string[] }[];
  ops: OpDigest[];
};

export type SourceInput =
  | { kind: "url"; url: string }
  | { kind: "spec"; name: string; specText: string };

export type DocsBundle = {
  kind: "openapi" | "html";
  sourceUrl: string;
  title: string;
  docsText: string;
  digest?: SpecDigest;
  shortlist: string[];
  pages?: string[];
  trail: { check: string; result: string }[];
};

export type StepId =
  | "fetch_docs"
  | "shortlist"
  | "draft_manifest"
  | "detect_auth"
  | "find_users"
  | "find_usage"
  | "validate"
  | "bundle";

export type StepStatus = "pending" | "running" | "done" | "warn" | "error";

export type Step = { id: StepId; status: StepStatus; finding?: string; ms?: number };

export type ValidationIssue = { path: string; message: string };

export type Validation = {
  ok: boolean;
  errors: ValidationIssue[];
  warnings: ValidationIssue[];
  facts: {
    endpoints: number;
    endpointsVerified: number;
    fieldsChecked: number;
    fieldsVerified: number;
    evidenceTotal: number;
    evidenceVerified: number;
  };
};

export type Confidence = { score: number; label: "high" | "medium" | "low"; reasons: string[] };

export type GenerateEvent =
  | { type: "step"; step: Step }
  | { type: "provider"; name: string; model: string; reason?: string }
  | { type: "attempt"; n: number; max: number }
  | { type: "delta"; text: string }
  | { type: "reset" }
  | { type: "docs"; docs: Omit<DocsBundle, "docsText"> & { docsChars: number } }
  | {
      type: "result";
      manifest: Manifest | null;
      raw?: string;
      validation: Validation;
      confidence: Confidence;
      digest?: SpecDigest;
      docsText: string;
      manifestHash?: string;
      runtimeHash: string;
      attempts: number;
      rejections: number;
      provider: string;
    }
  | { type: "error"; message: string; hint?: string };
