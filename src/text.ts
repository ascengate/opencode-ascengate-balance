// Display text for the TUI part: pure, so it runs under plain node in tests.

import { formatExact, formatMoney, type Balance, type FailureReason } from "./balance.ts"

export type Locale = "en" | "ru"

/** The terminal's locale. The desktop part does not use this: it follows the app's locale through `ctx.t`. */
export function pickLocale(env: Record<string, string | undefined>): Locale {
  const tag = env.LC_ALL || env.LC_MESSAGES || env.LANG || Intl.DateTimeFormat().resolvedOptions().locale
  return /^ru/i.test(tag ?? "") ? "ru" : "en"
}

const en = {
  brand: "Ascengate",
  title: "Ascengate balance",
  unavailable: "balance unavailable",
  keyLimit: "key limit",
  available: "Available",
  keyRemaining: "Key limit left",
  balance: "Account balance",
  pending: "Pending charges",
  empty: "Nothing left: requests are blocked.",
  limitedNote: "This key's limit runs out before the account balance.",
  stale: "Last update failed; showing the previous amount.",
  unconfigured: "No Ascengate API key found. Set it on the ascengate provider, or ASCENGATE_API_KEY.",
  refreshed: "Ascengate balance refreshed",
  commandShow: "Show Ascengate balance",
  commandRefresh: "Refresh Ascengate balance",
  commandGroup: "Ascengate",
  reason: {
    unauthorized: "The key is invalid or revoked.",
    forbidden: "The account is blocked.",
    http: "The gateway returned an error.",
    network: "The gateway did not respond.",
    invalid: "The gateway sent an unexpected reply.",
    config: "The base URL is not a valid http(s) URL.",
  },
} as const

type Dictionary = { readonly [K in keyof typeof en]: (typeof en)[K] extends string ? string : Record<FailureReason, string> }

const ru: Dictionary = {
  brand: "Ascengate",
  title: "Баланс Ascengate",
  unavailable: "баланс недоступен",
  keyLimit: "лимит ключа",
  available: "Доступно",
  keyRemaining: "Остаток лимита ключа",
  balance: "Баланс аккаунта",
  pending: "Отложенные списания",
  empty: "Баланс исчерпан: запросы блокируются.",
  limitedNote: "Лимит этого ключа закончится раньше баланса аккаунта.",
  stale: "Последнее обновление не удалось; показана прежняя сумма.",
  unconfigured: "Ключ Ascengate не найден. Укажите его у провайдера ascengate или в ASCENGATE_API_KEY.",
  refreshed: "Баланс Ascengate обновлён",
  commandShow: "Показать баланс Ascengate",
  commandRefresh: "Обновить баланс Ascengate",
  commandGroup: "Ascengate",
  reason: {
    unauthorized: "Ключ неверный или отозван.",
    forbidden: "Аккаунт заблокирован.",
    http: "Шлюз вернул ошибку.",
    network: "Шлюз не ответил.",
    invalid: "Шлюз прислал неожиданный ответ.",
    config: "Базовый URL не является http(s) адресом.",
  },
}

export type Text = Dictionary

export function dictionary(locale: Locale): Text {
  return locale === "ru" ? ru : en
}

/** What the footer shows: the smaller of the account's and the key's amount. */
export function footerLabel(balance: Balance, t: Text): string {
  const amount = `${t.brand} ${formatMoney(balance.effective)}`
  return balance.limitedByKey ? `${amount} · ${t.keyLimit}` : amount
}

/** The dialog body: exact amounts, one per line. */
export function detailLines(balance: Balance, t: Text, stale: boolean): string[] {
  const lines = [`${t.available}: ${formatExact(balance.available)}`]
  if (balance.keyRemaining !== null) lines.push(`${t.keyRemaining}: ${formatExact(balance.keyRemaining)}`)
  if (balance.balance !== null) lines.push(`${t.balance}: ${formatExact(balance.balance)}`)
  if (balance.pending !== null) lines.push(`${t.pending}: ${formatExact(balance.pending)}`)
  if (balance.empty) lines.push("", t.empty)
  else if (balance.limitedByKey) lines.push("", t.limitedNote)
  if (stale) lines.push("", t.stale)
  return lines
}

const REASONS = Object.keys(en.reason) as FailureReason[]

/** The dictionary as flat i18n keys (`reason_network`), the shape a desktop plugin declares. */
export function flatten(text: Text): Record<string, string> {
  const flat: Record<string, string> = {}
  for (const [key, value] of Object.entries(text)) {
    if (typeof value === "string") flat[key] = value
    else for (const reason of REASONS) flat[`${key}_${reason}`] = value[reason]
  }
  return flat
}

/** Rebuild the dictionary from a translate function over `flatten`'s keys. */
export function textFrom(translate: (key: string) => string): Text {
  const text: Record<string, unknown> = {}
  for (const [key, value] of Object.entries(en)) {
    text[key] =
      typeof value === "string"
        ? translate(key)
        : Object.fromEntries(REASONS.map((reason) => [reason, translate(`${key}_${reason}`)]))
  }
  return text as Text
}
