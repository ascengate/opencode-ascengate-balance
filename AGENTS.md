# AGENTS.md

OpenCode v2 plugin: shows the Ascengate balance (`GET {BASE_URL}/v1/balance`, spec in `~/Desktop/v1-balance-spec.md`) in the prompt footer. Plain TypeScript source, no build step: OpenCode loads `src/*.ts(x)` directly.

## Layout

| Path | Role |
|---|---|
| `src/index.ts` | Server part (`.`). Resolves key + base URL, registers the `ascengate-balance` RPC. |
| `src/rpc.ts` | Portable RPC contract (`./rpc`). JSON Schema, so outputs are `unknown` in TS. |
| `src/wire.ts` | `toWire` / `fromWire`: typed mapping for that payload. |
| `src/service.ts` | Fetch, 30 s cache, 3 s min refresh after failure/force, in-flight de-dup. No OpenCode imports. |
| `src/balance.ts` | Pure: `balanceUrl`, `parseDecimal` (BigInt), `normalizeBalance`, display formatting. |
| `src/text.ts` | Pure: en/ru dictionary, footer and dialog text. |
| `src/tui.tsx` | TUI part (`./tui`). Polls the RPC, renders slot `prompt.footer.status`, `/balance` + palette commands. |
| `scripts/check-package.mjs` | Manifest paths exist and ship in the tarball; no tests in it. |
| `test/*.test.ts` | `node --test` (Node strips types). |

## Invariants

- **The key stays in the server part.** The TUI only gets amounts and reason codes. Do not log the key or upstream error text.
- **No redirects** (`redirect: "manual"`): a redirect would send the key to another host.
- **Amounts are decimal strings.** Compare with `parseDecimal` (BigInt); `Number` is for display only. Values may be negative.
- **Show `available_usd`, or `key_remaining_usd` when smaller.** `null` means no key limit.
- **Failures never break the UI.** Keep the last good amount, greyed; no key means no pill.
- Imports use `.ts` extensions (`allowImportingTsExtensions`); keep them.

## Verify

```sh
pnpm test && pnpm typecheck && pnpm check:package
```

CI (`.github/workflows/ci.yml`, Node 22.19 and 24) runs the same three with `pnpm install --frozen-lockfile`; run `pnpm install` after touching dependencies so the lockfile stays current.

## Release

Bump `version` in `package.json`, commit to `main`, then `git tag vX.Y.Z && git push origin vX.Y.Z`. `.github/workflows/release.yml` checks the tag equals `v<version>` and is on `main`, reruns the checks, and runs `npm publish` (public; trusted publishing adds provenance on its own when the repo is public) through npm trusted publishing (OIDC, no token). One-time setup on npmjs.com for `@ascengate/opencode-ascengate-balance`: trusted publisher with owner `ascengate`, repo `opencode-ascengate-balance`, workflow `release.yml`. The first publish of a new package may need a manual `npm publish --access public` before a trusted publisher can be attached. Neither workflow has run yet; a version can never be republished.

Live check without touching the user's service: put `{"plugins":["<repo path>"]}` in a temp dir's `opencode.jsonc`, run `opencode --standalone` there in a PTY (screen via `pyte`), look for `Ascengate $…` in the prompt footer.
