export type Evidence = { quote: string; location: string; url?: string };

export type FieldMap = {
  field: string;
  path?: string;
  const?: string;
  enum_map?: { from: string; to: string }[];
};

export type PaginationType = "cursor" | "next_url" | "offset" | "page" | "link_header" | "none";

export type Pagination = {
  type: PaginationType;
  next?: string;
  param?: string;
  size_param?: string;
  size?: number;
};

export type Param = { name: string; value: string };

export type Stream = {
  id: string;
  entity: "users" | "usage";
  request: string;
  params: Param[];
  records: string;
  explode?: string;
  pagination: Pagination;
  map: FieldMap[];
  confidence: "high" | "medium" | "low";
  note?: string;
  evidence: Evidence[];
};

export type Bootstrap = {
  id: string;
  request: string;
  extract: { name: string; path: string; transform?: "last_segment" }[];
  evidence: Evidence[];
};

export type AuthType = "bearer" | "oauth2" | "api_key" | "basic";

export type Manifest = {
  app: string;
  base_url: string;
  docs_source: string;
  auth: { type: AuthType; header?: string; scopes: string[]; evidence: Evidence[] };
  rate_limit: {
    on_status: number;
    max_retries: number;
    retry_after_header?: string;
    evidence: Evidence[];
  };
  bootstrap: Bootstrap[];
  streams: Stream[];
  gaps: { field: string; reason: string; suggestion: string }[];
};

export type UserStatus = "active" | "pending" | "inactive";

export type User = {
  external_id: string;
  email: string;
  name?: string;
  role?: string;
  status: UserStatus;
  last_active_at?: string;
};

export type UsageEvent = {
  user_ref: string;
  metric: string;
  value: number;
  timestamp: string;
};

export type LogLevel = "debug" | "info" | "warn" | "error";

export type LogEvent = {
  ts: string;
  level: LogLevel;
  event: string;
  [key: string]: unknown;
};

export type ExchangeRecord = {
  method: string;
  url: string;
  status: number;
  latency_ms: number;
  attempt: number;
  headers: Record<string, string>;
  body: unknown;
};

export type StopReason = "end" | "cap" | "error";

export type Stats = {
  calls: number;
  retries: number;
  rate_limited: number;
  pages: number;
  users: number;
  usage: number;
  dropped: number;
  hosts: string[];
  stops: Record<string, StopReason>;
  started_at: number;
  elapsed_ms: number;
};

export type Limits = { maxCalls: number; maxRecords: number; timeoutMs: number };

export type ClientOptions = {
  token?: string;
  username?: string;
  password?: string;
  fetch?: typeof fetch;
  limits?: Partial<Limits>;
  onLog?: (e: LogEvent) => void;
  onExchange?: (r: ExchangeRecord) => void;
  sleep?: (ms: number) => Promise<void>;
  refreshToken?: () => Promise<string>;
};
