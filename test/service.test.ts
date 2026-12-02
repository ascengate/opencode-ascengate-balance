import assert from "node:assert/strict"
import { test } from "node:test"
import { createBalanceService, type Credentials } from "../src/service.ts"
import { fromWire, toWire } from "../src/wire.ts"

const creds: Credentials = { apiKey: "sk-secret", baseURL: "https://gw.example/v1" }
const ok = { balance_usd: "20.00", pending_usd: "0.0057", available_usd: "19.9943", key_remaining_usd: null }

function harness(respond: (url: string, init: RequestInit) => Response | Promise<Response>, ...rest: [credentials?: Credentials | null]) {
  const calls: Array<{ url: string; init: RequestInit }> = []
  let clock = 0
  let current: Credentials | undefined = rest.length === 0 ? creds : (rest[0] ?? undefined)
  const service = createBalanceService({
    resolve: async () => current,
    fetch: (async (url: string, init: RequestInit) => {
      calls.push({ url, init })
      return respond(url, init)
    }) as typeof fetch,
    now: () => clock,
  })
  return { service, calls, advance: (ms: number) => (clock += ms), setCredentials: (c: Credentials | undefined) => (current = c) }
}

const json = (value: unknown, status = 200) => new Response(JSON.stringify(value), { status })

test("sends the key as x-api-key to /v1/balance without following redirects", async () => {
  const h = harness(() => json(ok))
  await h.service.get()
  assert.equal(h.calls[0]!.url, "https://gw.example/v1/balance")
  assert.equal((h.calls[0]!.init.headers as Record<string, string>)["x-api-key"], "sk-secret")
  assert.equal(h.calls[0]!.init.redirect, "manual")
})

test("a good result is cached for 30s, then refetched", async () => {
  const h = harness(() => json(ok))
  await h.service.get()
  h.advance(29_000)
  await h.service.get()
  assert.equal(h.calls.length, 1)
  h.advance(2_000)
  await h.service.get()
  assert.equal(h.calls.length, 2)
})

test("force refreshes, but not more than once per 3s", async () => {
  const h = harness(() => json(ok))
  await h.service.get()
  h.advance(1_000)
  await h.service.get(true)
  assert.equal(h.calls.length, 1)
  h.advance(2_500)
  await h.service.get(true)
  assert.equal(h.calls.length, 2)
})

test("concurrent calls share one upstream request", async () => {
  const h = harness(() => json(ok))
  await Promise.all([h.service.get(), h.service.get(true), h.service.get()])
  assert.equal(h.calls.length, 1)
})

test("failures are retried after 3s, not 30s, and carry a reason only", async () => {
  let status = 401
  const h = harness(() => (status === 200 ? json(ok) : json({ type: "error", error: { message: "secret detail" } }, status)))
  const first = await h.service.get()
  assert.deepEqual(first, { state: "error", reason: "unauthorized" })
  status = 200
  h.advance(3_100)
  assert.equal((await h.service.get()).state, "ok")
})

test("maps 403, 5xx, redirects, bad bodies and network errors to reasons", async () => {
  const cases: Array<[() => Response | Promise<Response>, string]> = [
    [() => json({}, 403), "forbidden"],
    [() => json({}, 502), "http"],
    [() => new Response(null, { status: 302, headers: { location: "https://evil.example" } }), "http"],
    [() => json({ available_usd: 5 }), "invalid"],
    [() => new Response("<html>", { status: 200 }), "network"],
    [() => Promise.reject(new Error("boom")), "network"],
  ]
  for (const [respond, reason] of cases) {
    const h = harness(respond)
    assert.deepEqual(await h.service.get(), { state: "error", reason })
  }
})

test("no credentials: unconfigured without any request; a bad base URL is a config error", async () => {
  const none = harness(() => json(ok), null)
  assert.deepEqual(await none.service.get(), { state: "unconfigured" })
  assert.equal(none.calls.length, 0)
  const bad = harness(() => json(ok), { apiKey: "k", baseURL: "ascengate.me" })
  assert.deepEqual(await bad.service.get(), { state: "error", reason: "config" })
  assert.equal(bad.calls.length, 0)
})

test("a changed key invalidates the cache", async () => {
  const h = harness(() => json(ok))
  await h.service.get()
  h.setCredentials({ ...creds, apiKey: "sk-other" })
  await h.service.get()
  assert.equal(h.calls.length, 2)
})

test("wire round-trips every result and rejects foreign payloads", async () => {
  const h = harness(() => json({ ...ok, key_remaining_usd: "3.50" }))
  const okResult = await h.service.get()
  assert.deepEqual(fromWire(JSON.parse(JSON.stringify(toWire(okResult)))), okResult)
  for (const result of [{ state: "unconfigured" }, { state: "error", reason: "network" }] as const) {
    assert.deepEqual(fromWire(JSON.parse(JSON.stringify(toWire(result)))), result)
  }
  assert.equal(fromWire(undefined), undefined)
  assert.equal(fromWire({ state: "ok" }), undefined)
  assert.deepEqual(fromWire({ state: "error", reason: "weird" }), { state: "error", reason: "invalid" })
})
