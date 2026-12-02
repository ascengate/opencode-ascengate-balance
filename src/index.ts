import { Plugin } from "@opencode/plugin"
import { DEFAULT_BASE_URL } from "./balance.ts"
import { AscengateBalance } from "./rpc.ts"
import { createBalanceService, type Credentials } from "./service.ts"
import { toWire } from "./wire.ts"

const DEFAULT_PROVIDER = "ascengate"

function text(value: unknown): string | undefined {
  return typeof value === "string" && value.trim() !== "" ? value.trim() : undefined
}

export default Plugin.define({
  id: "ascengate-balance",
  async setup(ctx) {
    // Plugin options: { "provider": "<provider id>", "baseURL": "...", "apiKey": "..." }.
    const providerID = text(ctx.options.provider) ?? DEFAULT_PROVIDER

    // The key is the one the Ascengate provider already uses for requests:
    // the plugin option, then the provider's `settings.apiKey`, then the
    // provider's active connection, then ASCENGATE_API_KEY.
    async function resolve(): Promise<Credentials | undefined> {
      const providers = await ctx.provider.list()
      const provider = providers.data.find((candidate) => candidate.id === providerID)
      const settings = provider?.settings as Record<string, unknown> | undefined

      let apiKey = text(ctx.options.apiKey) ?? text(settings?.apiKey)
      if (apiKey === undefined) {
        const connection = await ctx.integration.connection.active(provider?.integrationID ?? providerID)
        const credential = connection ? await ctx.integration.connection.resolve(connection) : undefined
        if (credential?.type === "key") apiKey = text(credential.key)
      }
      apiKey ??= text(process.env.ASCENGATE_API_KEY)
      if (apiKey === undefined) return undefined

      const baseURL =
        text(ctx.options.baseURL) ?? text(settings?.baseURL) ?? text(process.env.ASCENGATE_BASE_URL) ?? DEFAULT_BASE_URL
      return { apiKey, baseURL }
    }

    const service = createBalanceService({ resolve })
    const registration = await ctx.rpc.register(AscengateBalance, {
      get: async (input) => toWire(await service.get((input as { force?: unknown }).force === true)),
    })
    return () => registration.dispose()
  },
})
