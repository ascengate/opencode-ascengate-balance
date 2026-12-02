# opencode-ascengate-balance

Ascengate balance for [OpenCode](https://opencode.ai) v2, in the terminal and the desktop app. Same idea as `dsh-ascengate-balance` and `tern-ascengate-balance`: it shows `available_usd` from `GET {BASE_URL}/v1/balance` in the prompt footer, or the key's remaining limit when that is smaller (the footer then adds "key limit").

Common to both:

- Shows `available_usd`, or the key's remaining limit when that is smaller (then it adds "key limit").
- Nothing is shown until a key is found. On 401/403, network errors, timeouts and bad bodies it says "balance unavailable". Upstream error text is never shown, only a translated reason.
- Refreshes every 30 s, and 1.5 s after a model request finishes (at most once per 5 s).

## Terminal

The amount sits in the prompt footer, on the home screen and in every session:

```
/private/tmp/project    Ascengate $19.99
```

It turns red when nothing is left (requests are blocked), and greys out the last good amount when an update fails. `/balance` (or the command palette, **Show Ascengate balance**) opens exact amounts: available, key limit left, account balance, pending charges. **Refresh Ascengate balance** in the palette forces an update. English and Russian, following `LC_ALL` / `LANG`.

## Desktop app

A **coin icon in the window titlebar**, on every screen. It shows no text by itself: OpenCode displays a titlebar pill's label only while you **hover** it.

- **Hover the coin** to read the amount. The label depends on the state:

  | State | Hover label |
  |---|---|
  | Key found, amount known | `Ascengate $19.99` |
  | Key limit is smaller than the balance | `Ascengate $3.50 · key limit` |
  | Nothing left (zero or negative) | `Ascengate $0.00` (the coin is not tinted) |
  | Update failed and no earlier amount | `Ascengate: balance unavailable` |
  | Update failed after a good one | the last good amount, unchanged |
  | No key found | no coin at all |

- **Click the coin** to refresh now. **Refresh Ascengate balance** is also in the command palette.
- The coin appears once a key is found.
- The strings follow the app's language setting (English and Russian).

The desktop plugin API has no slot in the model/effort row and no always-visible text in the titlebar, so a hover label is as visible as a plugin can make the amount there.

## Install

```sh
opencode plugin add @ascengate/opencode-ascengate-balance
```

or add it to the config yourself:

```jsonc
// ~/.config/opencode/opencode.jsonc
{
  "plugins": ["@ascengate/opencode-ascengate-balance"]
}
```

The desktop app reads only `opencode.json(c)`, not `cli.json`, so list the plugin there (`opencode plugin add` does this). One entry loads every part: the server part holds the key and calls the gateway, the TUI part draws the footer (it works against a remote server too), the desktop part draws the pill. For a local checkout, put its path in `plugins` instead.

## Key and URL

Nothing to configure if requests already go through an `ascengate` provider. The server part takes, in order:

| | Sources |
|---|---|
| API key | plugin option `apiKey`, the provider's `settings.apiKey`, the provider's active `/connect` key, `ASCENGATE_API_KEY` |
| Base URL | plugin option `baseURL`, the provider's `settings.baseURL`, `ASCENGATE_BASE_URL`, default `https://ascengate.me/v1` |

The provider is `ascengate` unless you name another:

```jsonc
{ "plugins": [{ "package": "@ascengate/opencode-ascengate-balance", "options": { "provider": "my-gateway" } }] }
```

A trailing `/v1` is fine, it is never doubled. The key is sent only to the base URL (redirects are not followed), never logged, and never leaves the server process: the TUI receives amounts and reason codes only.

## Develop

```sh
pnpm install
pnpm build         # dist/gui-experimental.cjs, the desktop bundle (needed before pack/publish)
pnpm test          # node --test: URL, exact decimals, key-limit choice, cache, failures
pnpm typecheck
```

Not checked against a gateway under failure (401/403 against the real one): those paths are covered by unit tests with a fake `fetch`. The 200 path was checked against the real gateway through OpenCode 2.4.2, in a PTY.
