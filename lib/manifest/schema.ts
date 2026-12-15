import { z } from "zod";

const Evidence = z.object({
  quote: z.string().min(8).max(600),
  location: z.string().min(1),
  url: z.string().optional(),
});

const RequestLine = z
  .string()
  .regex(/^GET \/\S*$/, "must be `GET /path` (only GET is allowed, path must start with /)");

const FieldMap = z
  .object({
    field: z.string().min(1),
    path: z.string().regex(/^\$(item)?(\.|\[|$)/, "JSONPath must start with $ or $item").optional(),
    const: z.string().optional(),
    enum_map: z.array(z.object({ from: z.string(), to: z.string() })).optional(),
  })
  .refine((f) => (f.path === undefined) !== (f.const === undefined), "set exactly one of path or const");

const Stream = z.object({
  id: z.string().regex(/^[a-z0-9_]+$/, "lowercase snake_case id"),
  entity: z.enum(["users", "usage"]),
  request: RequestLine,
  params: z.array(z.object({ name: z.string().min(1), value: z.string() })),
  records: z.string().startsWith("$"),
  explode: z.string().startsWith("$").optional(),
  pagination: z.object({
    type: z.enum(["cursor", "next_url", "offset", "page", "link_header", "none"]),
    next: z.string().startsWith("$").optional(),
    param: z.string().optional(),
    size_param: z.string().optional(),
    size: z.number().int().positive().max(1000).optional(),
  }),
  map: z.array(FieldMap).min(1),
  confidence: z.enum(["high", "medium", "low"]),
  note: z.string().optional(),
  evidence: z.array(Evidence).min(1, "every stream needs at least one evidence quote"),
});

export const ManifestSchema = z.object({
  app: z.string().min(1),
  base_url: z.string().url().startsWith("https://"),
  docs_source: z.string(),
  auth: z.object({
    type: z.enum(["bearer", "oauth2", "api_key", "basic"]),
    header: z.string().optional(),
    scopes: z.array(z.string()),
    evidence: z.array(Evidence).min(1),
  }),
  rate_limit: z.object({
    on_status: z.number().int(),
    max_retries: z.number().int().min(0).max(5),
    retry_after_header: z.string().optional(),
    evidence: z.array(Evidence),
  }),
  bootstrap: z.array(
    z.object({
      id: z.string(),
      request: RequestLine,
      extract: z.array(
        z.object({ name: z.string().regex(/^\w+$/), path: z.string().startsWith("$"), transform: z.enum(["last_segment"]).optional() }),
      ),
      evidence: z.array(Evidence).min(1),
    }),
  ),
  streams: z.array(Stream).min(1),
  gaps: z.array(z.object({ field: z.string(), reason: z.string(), suggestion: z.string() })),
});

export const UserSchema = z.object({
  external_id: z.string().min(1),
  email: z.string().min(3).includes("@"),
  name: z.string().optional(),
  role: z.string().optional(),
  status: z.enum(["active", "pending", "inactive"]),
  last_active_at: z.string().optional(),
});

export const UsageSchema = z.object({
  user_ref: z.string().min(1),
  metric: z.string().min(1),
  value: z.number().finite(),
  timestamp: z.string().refine((s) => !Number.isNaN(Date.parse(s)), "timestamp must be a date"),
});

export const CANONICAL_USER_FIELDS = ["external_id", "email", "name", "role", "status", "last_active_at"] as const;
export const CANONICAL_USAGE_FIELDS = ["user_ref", "metric", "value", "timestamp"] as const;

const ev = { type: "array", items: { type: "object", properties: { quote: { type: "string" }, location: { type: "string" }, url: { type: "string" } }, required: ["quote", "location"] } };
const str = { type: "string" };
const strArr = { type: "array", items: str };

export const GEMINI_RESPONSE_SCHEMA = {
  type: "object",
  properties: {
    app: str,
    base_url: str,
    docs_source: str,
    auth: {
      type: "object",
      properties: { type: { type: "string", enum: ["bearer", "oauth2", "api_key", "basic"] }, header: str, scopes: strArr, evidence: ev },
      required: ["type", "scopes", "evidence"],
    },
    rate_limit: {
      type: "object",
      properties: { on_status: { type: "integer" }, max_retries: { type: "integer" }, retry_after_header: str, evidence: ev },
      required: ["on_status", "max_retries", "evidence"],
    },
    bootstrap: {
      type: "array",
      items: {
        type: "object",
        properties: {
          id: str,
          request: str,
          extract: {
            type: "array",
            items: { type: "object", properties: { name: str, path: str, transform: { type: "string", enum: ["last_segment"] } }, required: ["name", "path"] },
          },
          evidence: ev,
        },
        required: ["id", "request", "extract", "evidence"],
      },
    },
    streams: {
      type: "array",
      items: {
        type: "object",
        properties: {
          id: str,
          entity: { type: "string", enum: ["users", "usage"] },
          request: str,
          params: { type: "array", items: { type: "object", properties: { name: str, value: str }, required: ["name", "value"] } },
          records: str,
          explode: str,
          pagination: {
            type: "object",
            properties: {
              type: { type: "string", enum: ["cursor", "next_url", "offset", "page", "link_header", "none"] },
              next: str,
              param: str,
              size_param: str,
              size: { type: "integer" },
            },
            required: ["type"],
          },
          map: {
            type: "array",
            items: {
              type: "object",
              properties: {
                field: str,
                path: str,
                const: str,
                enum_map: { type: "array", items: { type: "object", properties: { from: str, to: str }, required: ["from", "to"] } },
              },
              required: ["field"],
            },
          },
          confidence: { type: "string", enum: ["high", "medium", "low"] },
          note: str,
          evidence: ev,
        },
        required: ["id", "entity", "request", "params", "records", "pagination", "map", "confidence", "evidence"],
      },
    },
    gaps: {
      type: "array",
      items: { type: "object", properties: { field: str, reason: str, suggestion: str }, required: ["field", "reason", "suggestion"] },
    },
  },
  required: ["app", "base_url", "docs_source", "auth", "rate_limit", "bootstrap", "streams", "gaps"],
} as const;
