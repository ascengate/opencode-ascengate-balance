// The RPC payload between the server part and the TUI part. JSON Schema
// outputs are `unknown` in TypeScript, so both directions live here.

import type { Balance, FailureReason } from "./balance.ts"
import type { Result } from "./service.ts"

const REASONS: readonly FailureReason[] = ["unauthorized", "forbidden", "http", "network", "invalid", "config"]

export function toWire(result: Result) {
  if (result.state === "unconfigured") return { state: "unconfigured" as const }
  if (result.state === "error") return { state: "error" as const, reason: result.reason }
  return { state: "ok" as const, ...result.balance }
}

function amount(value: unknown): string | undefined {
  return typeof value === "string" ? value : undefined
}

function nullableAmount(value: unknown): string | null {
  return typeof value === "string" ? value : null
}

/** Undefined when the payload is not one `toWire` could have produced. */
export function fromWire(value: unknown): Result | undefined {
  if (typeof value !== "object" || value === null) return undefined
  const wire = value as Record<string, unknown>
  if (wire.state === "unconfigured") return { state: "unconfigured" }
  if (wire.state === "error") {
    const reason = REASONS.find((candidate) => candidate === wire.reason)
    return { state: "error", reason: reason ?? "invalid" }
  }
  if (wire.state !== "ok") return undefined
  const available = amount(wire.available)
  const effective = amount(wire.effective)
  if (available === undefined || effective === undefined) return undefined
  const balance: Balance = {
    available,
    balance: nullableAmount(wire.balance),
    pending: nullableAmount(wire.pending),
    keyRemaining: nullableAmount(wire.keyRemaining),
    effective,
    limitedByKey: wire.limitedByKey === true,
    empty: wire.empty === true,
  }
  return { state: "ok", balance }
}
