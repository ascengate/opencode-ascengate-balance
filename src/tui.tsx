import { Plugin } from "@opencode/plugin/tui"
import { Show } from "solid-js"
import type { Balance, FailureReason } from "./balance.ts"
import { AscengateBalance } from "./rpc.ts"
import { fromWire } from "./wire.ts"
import { dictionary, detailLines, footerLabel, pickLocale } from "./text.ts"

const POLL_MS = 30_000
// After a model request finishes, refresh once: soon, but not on every burst.
const AFTER_RUN_DELAY_MS = 1_500
const AFTER_RUN_MIN_GAP_MS = 5_000

interface View {
  status: "loading" | "ok" | "error" | "unconfigured"
  /** The last good amount; kept, greyed, through transient failures. */
  balance?: Balance
  reason?: FailureReason
}

export default Plugin.define({
  id: "ascengate-balance.tui",
  setup(context) {
    const t = dictionary(pickLocale())
    const rpc = context.client.rpc(AscengateBalance)
    const [view, update] = context.storage.memory<View>("balance", { initial: { status: "loading" } })

    let inflight: Promise<void> | undefined
    function refresh(force = false): Promise<void> {
      inflight ??= (async () => {
        try {
          const location = context.location ?? context.data.location.default()
          const result = fromWire(await rpc.get({ force }, { location }))
          update((draft) => {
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
          })
        } catch {
          // The server part is missing or unreachable: same as a network failure.
          update((draft) => {
            draft.status = "error"
            draft.reason = "network"
          })
        } finally {
          inflight = undefined
        }
      })()
      return inflight
    }

    void refresh()
    const poll = setInterval(() => void refresh(), POLL_MS)

    let afterRunTimer: ReturnType<typeof setTimeout> | undefined
    let lastAfterRun = 0
    const scheduleAfterRun = () => {
      if (afterRunTimer !== undefined) return
      const wait = Math.max(AFTER_RUN_DELAY_MS, lastAfterRun + AFTER_RUN_MIN_GAP_MS - Date.now())
      afterRunTimer = setTimeout(() => {
        afterRunTimer = undefined
        lastAfterRun = Date.now()
        void refresh(true)
      }, wait)
    }
    const stops = [
      context.data.on("session.execution.succeeded", scheduleAfterRun),
      context.data.on("session.execution.failed", scheduleAfterRun),
      context.data.on("session.execution.interrupted", scheduleAfterRun),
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
      clearInterval(poll)
      if (afterRunTimer !== undefined) clearTimeout(afterRunTimer)
      for (const stop of stops) stop()
      unslot()
    }
  },
})
