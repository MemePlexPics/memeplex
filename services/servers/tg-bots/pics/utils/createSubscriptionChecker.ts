import type { TTelegrafContext } from '../types'
import { createSubscriptionCache } from './searchSubscriptionCache'
import { getChannelSubscription } from './searchSubscriptionChannels'

export type SubscriptionChecker = (ctx: TTelegrafContext) => Promise<string[]>

export const createSubscriptionChecker = (channels: readonly string[]): SubscriptionChecker => {
  const cache = createSubscriptionCache()

  return async ctx => {
    const now = Date.now()
    cache.prune(now)
    const missing: string[] = []
    for (const channel of channels) {
      try {
        const key = `${ctx.botInfo.id}:${ctx.from.id}:${channel}`
        if (cache.has(key, now)) continue
        const subscribed = await getChannelSubscription(ctx, channel)
        if (subscribed === false) missing.push(channel)
        else if (subscribed === true) cache.add(key)
      } catch {
        continue
      }
    }
    return missing
  }
}
