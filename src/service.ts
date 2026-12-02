// Fetches, caches and de-duplicates `GET /v1/balance`. No OpenCode imports, so
// it runs under plain node in tests. The key never leaves this module except
// as the request header; results carry amounts and reason codes only.

import { balanceUrl, normalizeBalance, reasonForStatus, type Balance, type FailureReason } from "./balance.ts"

export interface Credentials {
  readonly apiKey: string
  readonly baseURL: string
}

export type Result =
  | { readonly state: "ok"; readonly balance: Balance }
  | { readonly state: "error"; readonly reason: FailureReason }
  | { readonly state: "unconfigured" }

export interface ServiceOptions {
  /** Called on every `get`, so a changed key or URL takes effect at once. */
  readonly resolve: () => Promise<Credentials | undefined>
  readonly fetch?: typeof fetch
  readonly now?: () => number
  /** How long a successful result is served from cache. */
  readonly cacheTtlMs?: number
  /** Minimum gap between upstream calls after a failure or a forced refresh. */
  readonly minRefreshMs?: number
  readonly timeoutMs?: number
}

export function createBalanceService(options: ServiceOptions) {
  const doFetch = options.fetch ?? fetch
  const now = options.now ?? Date.now
  const cacheTtlMs = options.cacheTtlMs ?? 30_000
  const minRefreshMs = options.minRefreshMs ?? 3_000
  const timeoutMs = options.timeoutMs ?? 10_000

  let last: { readonly identity: string; readonly at: number; readonly result: Result } | undefined
  let inflight: { readonly identity: string; readonly promise: Promise<Result> } | undefined

  async function load(url: string, apiKey: string): Promise<Result> {
    try {
      const response = await doFetch(url, {
        headers: { "x-api-key": apiKey, accept: "application/json" },
        // A redirect would carry the key to another host.
        redirect: "manual",
        signal: AbortSignal.timeout(timeoutMs),
      })
      if (response.status !== 200) return { state: "error", reason: reasonForStatus(response.status) }
      const balance = normalizeBalance(await response.json())
      return balance === undefined ? { state: "error", reason: "invalid" } : { state: "ok", balance }
    } catch {
      return { state: "error", reason: "network" }
    }
  }

  return {
    async get(force = false): Promise<Result> {
      const credentials = await options.resolve()
      if (credentials === undefined) return { state: "unconfigured" }
      const url = balanceUrl(credentials.baseURL)
      if (url === undefined) return { state: "error", reason: "config" }
      const identity = `${url}\n${credentials.apiKey}`

      if (inflight?.identity === identity) return inflight.promise
      if (last?.identity === identity) {
        const ttl = last.result.state === "ok" && !force ? cacheTtlMs : minRefreshMs
        if (now() - last.at < ttl) return last.result
      }

      const promise = load(url, credentials.apiKey).then((result) => {
        last = { identity, at: now(), result }
        return result
      })
      const entry = { identity, promise }
      inflight = entry
      void promise.finally(() => {
        if (inflight === entry) inflight = undefined
      })
      return promise
    },
  }
}
