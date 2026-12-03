import 'dotenv/config'
import { getTranslation } from '../i18n'
import type { TTelegrafContext } from '../types'

const CACHE_TTL = 30 * 24 * 60 * 60 * 1000
const GATE_TIMEOUT = 3_000

export const createSearchSubscriptionGate = (requiredChannels?: string) => {
  const channels = [
    ...new Set(
      (requiredChannels ?? '').split(',').flatMap(value => {
        const match = /^(?:@|https?:\/\/t\.me\/)?([a-z][a-z0-9_]{4,31})\/?$/i.exec(value.trim())
        return match ? [`@${match[1].toLowerCase()}`] : []
      }),
    ),
  ]
  const subscriptions = new Map<string, number>()
  let pruneAt = Date.now() + CACHE_TTL

  const findMissingSubscriptions = async (ctx: TTelegrafContext) => {
    try {
      if (await ctx.hasPremiumSubscription) return
    } catch {
      return
    }

    const now = Date.now()
    if (now >= pruneAt) {
      for (const [key, expiresAt] of subscriptions) {
        if (expiresAt <= now) subscriptions.delete(key)
      }
      pruneAt = now + CACHE_TTL
    }

    const missing: string[] = []
    for (const channel of channels) {
      try {
        const key = `${ctx.botInfo.id}:${ctx.from.id}:${channel}`
        if ((subscriptions.get(key) ?? 0) > now) continue
        subscriptions.delete(key)
        const botMember = await ctx.telegram.getChatMember(channel, ctx.botInfo.id)
        if (botMember.status !== 'administrator' && botMember.status !== 'creator') continue

        const member = await ctx.telegram.getChatMember(channel, ctx.from.id)
        if (
          member.status === 'left' ||
          member.status === 'kicked' ||
          (member.status === 'restricted' && member.is_member === false)
        ) {
          missing.push(channel)
        } else if (
          member.status === 'member' ||
          member.status === 'administrator' ||
          member.status === 'creator' ||
          (member.status === 'restricted' && member.is_member === true)
        ) {
          subscriptions.set(key, Date.now() + CACHE_TTL)
        }
      } catch {
        continue
      }
    }
    return missing
  }

  return async (ctx: TTelegrafContext): Promise<boolean> => {
    if (ctx.inlineQuery || channels.length === 0) return true
    const timeout = Promise.withResolvers<undefined>()
    const timer = setTimeout(timeout.resolve, GATE_TIMEOUT)
    const missing = await Promise.race([
      findMissingSubscriptions(ctx),
      timeout.promise,
    ]).finally(() => clearTimeout(timer))

    if (!missing?.length) return true
    if (!ctx.session.usedSearchSubscriptionTrial) {
      ctx.session.usedSearchSubscriptionTrial = true
      return true
    }
    await ctx.reply(
      getTranslation(ctx.from.language_code).message.requiredSearchSubscriptions(
        missing.join(', '),
      ),
    )
    return false
  }
}

export const requireSearchSubscriptions = createSearchSubscriptionGate(
  process.env.REQUIRED_SUB_BOT_CHANNELS,
)
