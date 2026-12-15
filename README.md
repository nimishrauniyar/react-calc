# nimish

Point it at API docs. Get a read-only TypeScript client that was validated against the spec and tested before it ships.

```
 docs URL / OpenAPI file
        |
        v
  detect spec ──> shortlist GET endpoints ──> model writes manifest JSON
                                                      |
                              validator checks every path, param,
                              field and quote against the spec (3 tries)
                                                      |
                                                      v
        production <── signed replay pass <── sandbox run (mock or live)
```

The model never writes code. A hand-written runtime (`lib/runtime`) executes the manifest, so the same code runs in the sandbox, in production and in the downloaded zip. Hashes of the manifest and the runtime are checked at each step.

## Run it

```
npm install
npm run dev
```

No server secrets are needed locally. In production set `REPLAY_SECRET` (16+ random characters), which signs replay reports.

## Model keys are bring-your-own

Paste a Gemini key (primary) and optionally a Groq key (fallback) on the Source screen. Each is checked against the provider's free model-metadata endpoint before it is used.

- Kept in browser memory. A reload clears them. An opt-in checkbox keeps them in sessionStorage until the tab closes.
- Sent to this app's server once per generation over HTTPS, forwarded to the provider, then dropped. Not stored, not logged, not in a URL.
- Error text is scrubbed of anything key-shaped before it reaches the browser.
- No key? Calendly has a recorded manifest you can run without a model. It is labelled as a fixture everywhere.

The same rule applies to the target API's token in the sandbox and production screens.

## Safeguards

- GET only, host locked to the documented API, https only, private addresses blocked, manual redirects.
- PII is masked in logs, previews and stored fixtures.
- Every endpoint, field and quote must exist in the spec or the docs text.
- Production runs only with an HMAC-signed replay report whose manifest and runtime hashes match the current ones.
- Security headers (CSP, nosniff, no referrer, frame-ancestors none) and `no-store` on API responses.

## Known limits

- OpenAPI first. HTML-only docs are crawled best effort, so field paths there cannot be checked against a schema.
- Python export is not offered: only the code that ran in the sandbox ships.
- Integrations are stored in this browser's localStorage. Large specs may not fit and are re-uploaded.
- The replay signature proves a replay passed on this server for this exact manifest and runtime. It is a process gate, not user authentication: anyone who can reach the app can request one. Add auth in front of it before exposing production runs to untrusted users.
- Rate limits are per serverless instance and slow abuse rather than stop it.
- Calendly's spec has no rate-limit text or response examples, so those parts fall back to defaults and say so.

## Deploy

Import the repo in Vercel, set `REPLAY_SECRET`, deploy. No model keys go in the environment.

## Tests

`npm test` covers the validator, runtime, replay, masking, SSRF guards, key handling, the signed production gate at the route level, and the design rules. `npm run e2e` drives the whole S1 to S5 flow in a browser against a running server.
