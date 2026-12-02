// Polling and state shared by the TUI and desktop parts. No OpenCode imports.

import type { Balance, FailureReason } from "./balance.ts"
import { fromWire } from "./wire.ts"

export interface View {
  status: "loading" | "ok" | "error" | "unconfigured"
  /** The last good amount; kept, greyed, through transient failures. */
  balance?: Balance
  reason?: FailureReason
}

/** Fold a raw RPC payload into the view; anything unreadable is a failure, not a crash. */
export function apply(draft: View, payload: unknown): void {
  const result = fromWire(payload)
  if (result === undefined) {
    draft.status = "error"
    draft.reason = "invalid"
  } else if (result.state === "ok") {
    draft.status = "ok"
    draft.reason = undefined
    draft.balance = { ...result.balance }
  } else if (result.state === "unconfigured") {
    draft.status = "unconfigured"
    draft.reason = undefined
    draft.balance = undefined
  } else {
    draft.status = "error"
    draft.reason = result.reason
  }
}

export const POLL_MS = 30_000
// After a model request finishes, refresh once: soon, but not on every burst.
export const AFTER_RUN_DELAY_MS = 1_500
export const AFTER_RUN_MIN_GAP_MS = 5_000

export interface RefresherOptions {
  /** Calls the server part's `get`; rejects when it is missing or unreachable. */
  readonly load: (force: boolean) => Promise<unknown>
  readonly update: (mutation: (draft: View) => void) => void
}

export function createRefresher(options: RefresherOptions) {
  let inflight: Promise<void> | undefined
  let afterRunTimer: ReturnType<typeof setTimeout> | undefined
  let lastAfterRun = 0

  function refresh(force = false): Promise<void> {
    inflight ??= (async () => {
      try {
        const payload = await options.load(force)
        options.update((draft) => apply(draft, payload))
      } catch {
        options.update((draft) => {
          draft.status = "error"
          draft.reason = "network"
        })
      } finally {
        inflight = undefined
      }
    })()
    return inflight
  }

  /** Call when a model request finished, failed or was interrupted. */
  function afterRun(): void {
    if (afterRunTimer !== undefined) return
    const wait = Math.max(AFTER_RUN_DELAY_MS, lastAfterRun + AFTER_RUN_MIN_GAP_MS - Date.now())
    afterRunTimer = setTimeout(() => {
      afterRunTimer = undefined
      lastAfterRun = Date.now()
      void refresh(true)
    }, wait)
  }

  /** Refresh now and every 30 s. Returns the cleanup. */
  function start(): () => void {
    void refresh()
    const poll = setInterval(() => void refresh(), POLL_MS)
    return () => {
      clearInterval(poll)
      if (afterRunTimer !== undefined) clearTimeout(afterRunTimer)
      afterRunTimer = undefined
    }
  }

  return { refresh, afterRun, start }
}
