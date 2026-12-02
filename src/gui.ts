// Desktop part: a pill above the composer of each session. Window code only,
// so it runs where there is no `process`; bundled to one CJS file by vite.
import { onCleanup } from "solid-js"
import { createStore, produce } from "solid-js/store"
import { Command, ComposerPill, createKeyed, Plugin } from "@opencode/plugin/gui"
import { AscengateBalance } from "./rpc.ts"
import { createRefresher, type View } from "./refresher.ts"
import { detailLines, dictionary, flatten, footerLabel, textFrom } from "./text.ts"

export default Plugin.define({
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

    ctx.add(Command, () => ({
      id: "refresh",
      title: ctx.t("commandRefresh"),
      run: () => void refresh(true),
    }))

    return start()
  },
})
