import assert from "node:assert/strict"
import { test } from "node:test"
import { apply, createRefresher, type View } from "../src/refresher.ts"

const ok = {
  state: "ok",
  available: "19.9943",
  balance: "20.00",
  pending: "0.0057",
  keyRemaining: null,
  effective: "19.9943",
  limitedByKey: false,
  empty: false,
}

test("a failure keeps the last good amount and flags the view as an error", () => {
  const view: View = { status: "loading" }
  apply(view, ok)
  assert.equal(view.status, "ok")
  apply(view, { state: "error", reason: "network" })
  assert.equal(view.status, "error")
  assert.equal(view.reason, "network")
  assert.equal(view.balance?.available, "19.9943")
})

test("no key clears the amount; an unreadable payload is an error, not a crash", () => {
  const view: View = { status: "loading" }
  apply(view, ok)
  apply(view, { state: "unconfigured" })
  assert.deepEqual(view, { status: "unconfigured", reason: undefined, balance: undefined })
  apply(view, 42)
  assert.equal(view.status, "error")
  assert.equal(view.reason, "invalid")
})

test("refresh shares one in-flight call and survives a rejecting load", async () => {
  const view: View = { status: "loading" }
  let calls = 0
  let fail = false
  const refresher = createRefresher({
    load: async () => {
      calls++
      if (fail) throw new Error("down")
      return ok
    },
    update: (mutation) => mutation(view),
  })
  await Promise.all([refresher.refresh(), refresher.refresh(true)])
  assert.equal(calls, 1)
  assert.equal(view.status, "ok")
  fail = true
  await refresher.refresh()
  assert.equal(calls, 2)
  assert.deepEqual([view.status, view.reason, view.balance?.available], ["error", "network", "19.9943"])
})
