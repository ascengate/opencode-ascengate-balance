import assert from "node:assert/strict"
import { test } from "node:test"
import { normalizeBalance } from "../src/balance.ts"
import { detailLines, dictionary, footerLabel, pickLocale } from "../src/text.ts"

const make = (extra: Record<string, unknown> = {}) =>
  normalizeBalance({ balance_usd: "20.00", pending_usd: "0.0057", available_usd: "19.9943", key_remaining_usd: null, ...extra })!

test("pickLocale follows the environment, defaulting to English", () => {
  assert.equal(pickLocale({ LANG: "ru_RU.UTF-8" }), "ru")
  assert.equal(pickLocale({ LC_ALL: "en_US.UTF-8", LANG: "ru_RU.UTF-8" }), "en")
})

test("footer shows the smaller amount and marks a key limit", () => {
  const t = dictionary("en")
  assert.equal(footerLabel(make(), t), "Ascengate $19.99")
  assert.equal(footerLabel(make({ key_remaining_usd: "3.50" }), t), "Ascengate $3.50 · key limit")
  assert.equal(footerLabel(make({ available_usd: "-0.0031" }), dictionary("ru")), "Ascengate $0.00")
})

test("details list exact amounts and notes", () => {
  const t = dictionary("en")
  assert.deepEqual(detailLines(make(), t, false), [
    "Available: $19.9943",
    "Account balance: $20.00",
    "Pending charges: $0.0057",
  ])
  const empty = detailLines(make({ available_usd: "-0.0031" }), t, true)
  assert.equal(empty[0], "Available: -$0.0031")
  assert.ok(empty.includes(t.empty) && empty.includes(t.stale))
})

test("flatten and textFrom round-trip both dictionaries", async () => {
  const { flatten, textFrom } = await import("../src/text.ts")
  for (const locale of ["en", "ru"] as const) {
    const t = dictionary(locale)
    const flat = flatten(t)
    assert.deepEqual(textFrom((key) => flat[key]!), t)
  }
})
