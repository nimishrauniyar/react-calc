# nimish

Integration builder. Reads API docs, has a model write a manifest (JSON only), validates it against the spec, runs it on a hand-written GET-only runtime, and unlocks production on a signed replay pass.

## Rules for UI work

- Icons: Rune Icons only, through `components/icons.tsx`. One glyph per meaning, never the same glyph twice in a file. No sparkles icon.
- No shadows. Separate surfaces with 1px borders.
- Fonts: Matter for text, Season for display. Colours come from the tokens in `app/globals.css`.
- Avatars, if any are ever added: never initials. Use Inkfolk (styles folk/ink, seeded by user ID).
- `tests/design.test.ts` enforces the icon, shadow and storage rules. Run `npm test` before pushing.

## Rules for keys and tokens

- Model keys are bring-your-own. They are typed in the browser, sent per request, used once, and dropped. Never read them from env vars, never persist them to localStorage, never log them, never put them in a URL or an exported zip.
- API tokens for the target service follow the same rule.
- Anything that can reach a browser or a log goes through `scrub()` in `lib/llm/keys.ts`.

## Commands

`npm run dev`, `npm test`, `npm run typecheck`, `npm run build`. The runtime sources are embedded by `scripts/embed-runtime.mjs` on predev, prebuild and test.
