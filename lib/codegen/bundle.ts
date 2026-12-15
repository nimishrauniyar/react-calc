import type { Manifest } from "../runtime/types";
import { manifestHash } from "./hash";
import { RUNTIME_FILES, RUNTIME_HASH } from "./runtime-source.generated";

export function slugify(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "api";
}

function camel(s: string): string {
  const c = slugify(s).replace(/-([a-z0-9])/g, (_, x) => x.toUpperCase());
  return /^[a-z]/.test(c) ? c : `api${c}`;
}

export type Bundle = { files: Record<string, string>; manifestHash: string; runtimeHash: string; manifestFile: string };

export function bundle(manifest: Manifest): Bundle {
  const slug = slugify(manifest.app);
  const name = camel(manifest.app);
  const env = `${slug.toUpperCase().replace(/-/g, "_")}_TOKEN`;
  const manifestFile = `${slug}.manifest.json`;
  const mh = manifestHash(manifest);
  const users = manifest.streams.filter((s) => s.entity === "users").map((s) => s.id);
  const usage = manifest.streams.filter((s) => s.entity === "usage").map((s) => s.id);

  const client = `import { createClient, type Manifest } from "./runtime";
import manifestJson from "./${manifestFile}";

const manifest = manifestJson as Manifest;

export const ${name} = createClient(manifest, {
  token: process.env.${env},
});

// manifest sha256 ${mh}
// runtime  sha256 ${RUNTIME_HASH}
// users streams: ${users.join(", ") || "none"}
// usage streams: ${usage.join(", ") || "none"}
//
// for await (const user of ${name}.listUsers()) { ... }
// for await (const event of ${name}.listUsage({ since: "2026-01-01T00:00:00Z" })) { ... }
`;

  const readme = `# ${manifest.app} read-only integration

Generated from ${manifest.docs_source}.

\`client.ts\` is a hand-written runtime (\`runtime/\`) plus a validated manifest (\`${manifestFile}\`).
No line of TypeScript here was written by a language model. The model produced the manifest JSON only.

## Use

\`\`\`ts
import { ${name} } from "./client";

for await (const user of ${name}.listUsers()) console.log(user);
for await (const event of ${name}.listUsage({ since: "2026-01-01T00:00:00Z" })) console.log(event);
console.log(${name}.stats);
\`\`\`

Set \`${env}\`. Auth: ${manifest.auth.type}${manifest.auth.scopes.length ? `, scopes: ${manifest.auth.scopes.join(", ")}` : ""}.
Needs Node 20+ (global \`fetch\`, \`AbortSignal.timeout\`). Zero dependencies.

## What it does

| Brief item | Where |
|---|---|
| API client | \`runtime/createClient.ts\` driven by \`${manifestFile}\` |
| Auth | \`runtime/auth.ts\` (${manifest.auth.type}); \`refreshToken\` option for OAuth2 |
| Users and usage | ${manifest.streams.map((s) => `\`${s.id}\` (${s.entity})`).join(", ")} |
| Errors | \`runtime/request.ts\`: 401, 403, 404 fail fast with a hint; 429 and 5xx retry |
| Pagination | \`runtime/paginate.ts\`: ${[...new Set(manifest.streams.map((s) => s.pagination.type))].join(", ")} |
| Logging | \`runtime/log.ts\`: JSON lines, emails and tokens masked by \`runtime/mask.ts\` |

## Safeguards built into the runtime

- Only GET requests leave the client (\`runtime/guard.ts\`), and only to \`${new URL(manifest.base_url).host}\` over https.
- Retries honour \`Retry-After\`, with exponential backoff and jitter, at most ${manifest.rate_limit.max_retries} times.
- Call, record and time caps through the \`limits\` option.

## Known gaps

${manifest.gaps.length ? manifest.gaps.map((g) => `- **${g.field}**: ${g.reason} Suggestion: ${g.suggestion}`).join("\n") : "None recorded."}

## Integrity

- manifest sha256: \`${mh}\`
- runtime sha256: \`${RUNTIME_HASH}\`
`;

  const files: Record<string, string> = { "client.ts": client, [manifestFile]: `${JSON.stringify(manifest, null, 2)}\n`, "README.md": readme };
  for (const [k, v] of Object.entries(RUNTIME_FILES)) files[`runtime/${k}`] = v;
  return { files, manifestHash: mh, runtimeHash: RUNTIME_HASH, manifestFile };
}
