import { Rpc } from "@opencode/plugin/rpc"

const money = { type: "string" } as const
const nullableMoney = { type: ["string", "null"] } as const

/** Ascengate balance, served by the server part and read by the TUI part. */
export const AscengateBalance = Rpc.define({
  id: "ascengate-balance",
  methods: {
    get: {
      input: {
        type: "object",
        properties: { force: { type: "boolean" } },
        additionalProperties: false,
      },
      output: {
        type: "object",
        properties: {
          state: { enum: ["ok", "error", "unconfigured"] },
          /** Set when `state` is `error`. */
          reason: { enum: ["unauthorized", "forbidden", "http", "network", "invalid", "config"] },
          /** Set when `state` is `ok`. */
          available: money,
          balance: nullableMoney,
          pending: nullableMoney,
          keyRemaining: nullableMoney,
          effective: money,
          limitedByKey: { type: "boolean" },
          empty: { type: "boolean" },
        },
        required: ["state"],
        additionalProperties: false,
      },
    },
  },
  events: {},
})
