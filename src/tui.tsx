import { Plugin } from "@opencode/plugin/tui"
import { Show } from "solid-js"
import { AscengateBalance } from "./rpc.ts"
import { createRefresher, type View } from "./refresher.ts"
import { dictionary, detailLines, footerLabel, pickLocale } from "./text.ts"

export default Plugin.define({
  id: "ascengate-balance.tui",
  setup(context) {
    const t = dictionary(pickLocale(process.env))
    const rpc = context.client.rpc(AscengateBalance)
    const [view, update] = context.storage.memory<View>("balance", { initial: { status: "loading" } })

    const { refresh, afterRun, start } = createRefresher({
      load: (force) => rpc.get({ force }, { location: context.location ?? context.data.location.default() }),
      update,
    })
    const stopPolling = start()
    const stops = [
      context.data.on("session.execution.succeeded", afterRun),
      context.data.on("session.execution.failed", afterRun),
      context.data.on("session.execution.interrupted", afterRun),
    ]

    const label = () => {
      if (view.status === "unconfigured" || view.status === "loading") return undefined
      if (view.balance !== undefined) return footerLabel(view.balance, t)
      return `${t.brand}: ${t.unavailable}`
    }
    const color = () => {
      const theme = context.theme
      if (view.status === "error") return theme.text.muted
      if (view.balance?.empty) return theme.text.feedback.error.base
      return theme.text.base
    }
    const Pill = () => (
      <Show when={label()}>
        <text fg={color()}>{label()}</text>
      </Show>
    )
    // The prompt footer shows on the home screen and in every session.
    const unslot = context.ui.slot({ append: "prompt.footer.status", render: () => <Pill /> })

    async function show() {
      await refresh(true)
      const message =
        view.status === "unconfigured"
          ? t.unconfigured
          : view.balance !== undefined
            ? detailLines(view.balance, t, view.status === "error").join("\n")
            : t.reason[view.reason ?? "network"]
      await context.ui.dialog.alert({ title: t.title, message })
    }
    context.keymap.layer(() => ({
      mode: "global",
      commands: [
        {
          id: "ascengate-balance.show",
          title: t.commandShow,
          group: t.commandGroup,
          palette: true,
          slash: { name: "balance" },
          run: () => void show(),
        },
        {
          id: "ascengate-balance.refresh",
          title: t.commandRefresh,
          group: t.commandGroup,
          palette: true,
          run: () => {
            void refresh(true).then(() => context.ui.toast.show({ message: t.refreshed, variant: "success" }))
          },
        },
      ],
    }))

    return () => {
      stopPolling()
      for (const stop of stops) stop()
      unslot()
    }
  },
})
