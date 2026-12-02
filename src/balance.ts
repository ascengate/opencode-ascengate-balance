// Pure helpers for `GET /v1/balance`: URL building and exact decimal handling.
// Amounts arrive as decimal strings and must never go through float, except
// for display.

export const DEFAULT_BASE_URL = "https://ascengate.me/v1"

const SCALE = 12

/**
 * Balance endpoint for a client base URL, which may or may not end in `/v1`.
 * Undefined unless the base is an http(s) URL.
 */
export function balanceUrl(baseURL: string): string | undefined {
  const root = baseURL.trim().replace(/\/+$/, "").replace(/\/v1$/, "")
  if (!/^https?:\/\/[^/\s]+/.test(root)) return undefined
  return `${root}/v1/balance`
}

/** A decimal string (`"20.00"`, `"-0.0031"`) as a BigInt scaled by 10^12; undefined for anything else. */
export function parseDecimal(value: unknown): bigint | undefined {
  if (typeof value !== "string") return undefined
  const match = /^(-?)(\d+)(?:\.(\d+))?$/.exec(value.trim())
  if (match === null) return undefined
  const scaled = BigInt(match[2]! + (match[3] ?? "").slice(0, SCALE).padEnd(SCALE, "0"))
  return match[1] === "-" ? -scaled : scaled
}

export interface Balance {
  /** Account balance minus pending charges. What the gateway checks. */
  readonly available: string
  readonly balance: string | null
  readonly pending: string | null
  /** This key's remaining limit; null means the key has none. */
  readonly keyRemaining: string | null
  /** The smaller of `available` and `keyRemaining`: what runs out first. */
  readonly effective: string
  readonly limitedByKey: boolean
  /** `effective` is zero or below, so the gateway rejects requests. */
  readonly empty: boolean
}

/**
 * Reduce a 200 body to what the UI shows. Undefined when the body lacks a
 * usable `available_usd` or carries an unusable `key_remaining_usd`.
 */
export function normalizeBalance(body: unknown): Balance | undefined {
  if (typeof body !== "object" || body === null) return undefined
  const fields = body as Record<string, unknown>
  const available = parseDecimal(fields.available_usd)
  if (available === undefined) return undefined
  const keyRaw = fields.key_remaining_usd ?? null
  const keyRemaining = keyRaw === null ? undefined : parseDecimal(keyRaw)
  if (keyRaw !== null && keyRemaining === undefined) return undefined
  const limitedByKey = keyRemaining !== undefined && keyRemaining < available
  const effective = limitedByKey ? (keyRaw as string) : (fields.available_usd as string)
  return {
    available: fields.available_usd as string,
    balance: parseDecimal(fields.balance_usd) === undefined ? null : (fields.balance_usd as string),
    pending: parseDecimal(fields.pending_usd) === undefined ? null : (fields.pending_usd as string),
    keyRemaining: keyRaw as string | null,
    effective,
    limitedByKey,
    empty: (limitedByKey ? keyRemaining! : available) <= 0n,
  }
}

export type FailureReason = "unauthorized" | "forbidden" | "http" | "network" | "invalid" | "config"

/** Failure reason for a non-200 status. */
export function reasonForStatus(status: number): FailureReason {
  if (status === 401) return "unauthorized"
  if (status === 403) return "forbidden"
  return "http"
}

/** Display amount: cents normally, four decimals under one cent, never negative. */
export function formatMoney(amount: string): string {
  const n = Number(amount)
  if (!Number.isFinite(n) || n <= 0) return "$0.00"
  return `$${n.toFixed(n < 0.01 ? 4 : 2)}`
}

/** The server's decimal string with a dollar sign after any minus. */
export function formatExact(amount: string): string {
  return amount.startsWith("-") ? `-$${amount.slice(1)}` : `$${amount}`
}
