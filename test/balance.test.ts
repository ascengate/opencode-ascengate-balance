import assert from "node:assert/strict"
import { test } from "node:test"
import { balanceUrl, formatExact, formatMoney, normalizeBalance, parseDecimal, reasonForStatus } from "../src/balance.ts"

const body = { balance_usd: "20.00", pending_usd: "0.0057", available_usd: "19.9943", key_remaining_usd: null }

test("balanceUrl never doubles /v1 and rejects non-http bases", () => {
  assert.equal(balanceUrl("https://ascengate.me/v1"), "https://ascengate.me/v1/balance")
  assert.equal(balanceUrl(" https://ascengate.me/v1/ "), "https://ascengate.me/v1/balance")
  assert.equal(balanceUrl("https://ascengate.me"), "https://ascengate.me/v1/balance")
  assert.equal(balanceUrl("ascengate.me/v1"), undefined)
  assert.equal(balanceUrl("file:///etc/passwd"), undefined)
})

test("parseDecimal is exact and rejects non-decimals", () => {
  assert.ok(parseDecimal("0.0057")! < parseDecimal("0.01")!)
  assert.ok(parseDecimal("-0.0031")! < 0n)
  assert.equal(parseDecimal("-0.00"), 0n)
  assert.equal(parseDecimal("10"), parseDecimal("10.000"))
  for (const bad of ["", "1e3", "$1", "1,5", ".5", null, 5, undefined]) assert.equal(parseDecimal(bad), undefined)
})

test("normalizeBalance shows available when the key has no limit", () => {
  const b = normalizeBalance(body)!
  assert.equal(b.effective, "19.9943")
  assert.equal(b.limitedByKey, false)
  assert.equal(b.keyRemaining, null)
  assert.equal(b.empty, false)
})

test("normalizeBalance prefers a smaller key limit, not a larger one", () => {
  const smaller = normalizeBalance({ ...body, key_remaining_usd: "3.50" })!
  assert.equal(smaller.effective, "3.50")
  assert.equal(smaller.limitedByKey, true)
  const larger = normalizeBalance({ ...body, key_remaining_usd: "50.00" })!
  assert.equal(larger.effective, "19.9943")
  assert.equal(larger.limitedByKey, false)
})

test("normalizeBalance flags empty for zero and negative amounts, including via the key", () => {
  assert.equal(normalizeBalance({ ...body, available_usd: "0.00" })!.empty, true)
  assert.equal(normalizeBalance({ ...body, available_usd: "-0.0031" })!.empty, true)
  assert.equal(normalizeBalance({ ...body, key_remaining_usd: "0.00" })!.empty, true)
})

test("normalizeBalance rejects unusable bodies and drops malformed optional fields", () => {
  assert.equal(normalizeBalance(null), undefined)
  assert.equal(normalizeBalance({ ...body, available_usd: 19.99 }), undefined)
  assert.equal(normalizeBalance({ ...body, key_remaining_usd: "lots" }), undefined)
  const partial = normalizeBalance({ available_usd: "1.00", pending_usd: "x", extra: true })!
  assert.equal(partial.pending, null)
  assert.equal(partial.balance, null)
})

test("reasonForStatus", () => {
  assert.equal(reasonForStatus(401), "unauthorized")
  assert.equal(reasonForStatus(403), "forbidden")
  assert.equal(reasonForStatus(500), "http")
})

test("formatMoney never shows a negative and keeps sub-cent amounts visible", () => {
  assert.equal(formatMoney("19.9943"), "$19.99")
  assert.equal(formatMoney("0.0057"), "$0.0057")
  assert.equal(formatMoney("-0.0031"), "$0.00")
  assert.equal(formatMoney("0.00"), "$0.00")
  assert.equal(formatExact("-0.0031"), "-$0.0031")
  assert.equal(formatExact("20.00"), "$20.00")
})
