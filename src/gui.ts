// Desktop part: a pill above the composer of each session, and a titlebar pill on every screen, and a bottom strip outside sessions. Window code only,
// so it runs where there is no `process`; bundled to one CJS file by vite.
import { createRenderEffect, onCleanup } from "solid-js"
import { createStore, produce } from "solid-js/store"
import { Command, ComposerPill, createKeyed, Plugin, Slot, TitlebarItem } from "@opencode/plugin/gui"
import { AscengateBalance } from "./rpc.ts"
import { createRefresher, type View } from "./refresher.ts"
import { detailLines, dictionary, flatten, footerLabel, textFrom } from "./text.ts"

// The app has no money icon. A coin on a 16-pixel grid, drawn in currentColor.
const COIN =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16" fill="none">' +
  '<circle cx="8" cy="8" r="6.5" stroke="currentColor"/>' +
  '<path d="M10.2 6.1C9.8 5.5 9 5.2 8 5.2c-1.2 0-2.1.5-2.1 1.5 0 2.1 4.2 1 4.2 3.2 0 1-.9 1.5-2.1 1.5-1 0-1.8-.3-2.2-1" stroke="currentColor" stroke-linecap="round"/>' +
  '<path d="M8 3.9v1.3M8 10.8v1.3" stroke="currentColor" stroke-linecap="round"/></svg>'

export default Plugin.define({
  icons: { coin: COIN },
  // The app's own language setting picks the strings, through `ctx.t`.
  i18n: { en: flatten(dictionary("en")), ru: flatten(dictionary("ru")) },
  setup(ctx) {
    const translate = (key: string) => ctx.t(key as never)
    const [view, setView] = createStore<View>({ status: "loading" })

    const { refresh, afterRun, start } = createRefresher({
      load: (force) => ctx.client.rpc(AscengateBalance).get({ force }),
      update: (mutation) => setView(produce(mutation)),
    })

    createKeyed(
      () => ctx.servers.get("sidecar")?.data,
      (data) => {
        onCleanup(data.on("session.execution.succeeded", afterRun))
        onCleanup(data.on("session.execution.failed", afterRun))
        onCleanup(data.on("session.execution.interrupted", afterRun))
      },
    )

    ctx.add(ComposerPill, {
      id: "balance",
      show: () => {
        const t = textFrom(translate)
        const refreshRow = { id: "refresh", label: t.commandRefresh, run: () => void refresh(true) }
        if (view.status === "unconfigured" || view.status === "loading") return undefined
        const stale = view.status === "error"
        if (view.balance === undefined) {
          return {
            label: `${t.brand}: ${t.unavailable}`,
            tone: "warning" as const,
            title: t.title,
            rows: [{ id: "reason", label: t.reason[view.reason ?? "network"] }, refreshRow],
          }
        }
        return {
          label: footerLabel(view.balance, t),
          tone: view.balance.empty ? ("danger" as const) : stale ? ("warning" as const) : undefined,
          title: t.title,
          rows: [
            ...detailLines(view.balance, t, stale)
              .filter((line) => line !== "")
              .map((label, index) => ({ id: String(index), label })),
            refreshRow,
          ],
        }
      },
    })

    // Visible on every screen, including Home. The pill's label shows on hover.
    ctx.add(TitlebarItem, () => {
      if (view.status === "unconfigured" || view.status === "loading") return undefined
      const t = textFrom(translate)
      return {
        id: "balance",
        label: view.balance === undefined ? `${t.brand}: ${t.unavailable}` : footerLabel(view.balance, t),
        title: t.title,
        icon: ctx.icons.coin,
        run: () => void refresh(true),
      }
    })

    // Home and other screens without a session have no composer pill, and the titlebar pill shows its amount only
    // on hover. A thin strip at the bottom shows it there; in a session the composer pill already does.
    ctx.add(Slot, {
      at: "window.bottom",
      render: () => {
        const strip = document.createElement("div")
        strip.style.cssText = "padding:3px 12px;font-size:12px;text-align:right;opacity:.75;cursor:pointer"
        strip.addEventListener("click", () => void refresh(true))
        createRenderEffect(() => {
          const t = textFrom(translate)
          const hidden = ctx.sessions.current() !== undefined || view.status === "unconfigured" || view.status === "loading"
          strip.style.display = hidden ? "none" : "block"
          if (hidden) return
          strip.textContent = view.balance === undefined ? `${t.brand}: ${t.unavailable}` : footerLabel(view.balance, t)
          strip.style.color = view.balance?.empty ? "var(--v2-text-text-danger, #e5484d)" : ""
        })
        return strip
      },
    })

    ctx.add(Command, () => ({
      id: "refresh",
      title: ctx.t("commandRefresh"),
      run: () => void refresh(true),
    }))

    return start()
  },
})
