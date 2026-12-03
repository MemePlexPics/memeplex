import 'dotenv/config'
import { getTranslation } from '../i18n'
import type { TTelegrafContext } from '../types'
import { createSubscriptionChecker } from './createSubscriptionChecker'
import type { SubscriptionChecker } from './createSubscriptionChecker'
import { parseRequiredChannels } from './searchSubscriptionChannels'

const GATE_TIMEOUT = 3_000

const checkFreeUserSubscriptions = async (
  ctx: TTelegrafContext,
  checkSubscriptions: SubscriptionChecker,
) => {
  try {
    if (await ctx.hasPremiumSubscription) return
  } catch {
    return
  }
  return checkSubscriptions(ctx)
}

const withinGateDeadline = async <T>(check: () => Promise<T>) => {
  const timeout = Promise.withResolvers<undefined>()
  const timer = setTimeout(timeout.resolve, GATE_TIMEOUT)
  return Promise.race([check(), timeout.promise]).finally(() => clearTimeout(timer))
}

const applySubscriptionPolicy = async (ctx: TTelegrafContext, missing?: string[]) => {
  if (!missing?.length) return true
  if (!ctx.session.usedSearchSubscriptionTrial) {
    ctx.session.usedSearchSubscriptionTrial = true
    return true
  }
  await ctx.reply(
    getTranslation(ctx.from.language_code).message.requiredSearchSubscriptions(missing.join(', ')),
  )
  return false
}

export const createSearchSubscriptionGate = (requiredChannels?: string) => {
  const channels = parseRequiredChannels(requiredChannels)
  const checkSubscriptions = createSubscriptionChecker(channels)

  return async (ctx: TTelegrafContext): Promise<boolean> => {
    if (ctx.inlineQuery || channels.length === 0) return true
    const missing = await withinGateDeadline(() =>
      checkFreeUserSubscriptions(ctx, checkSubscriptions),
    )
    return applySubscriptionPolicy(ctx, missing)
  }
}

export const requireSearchSubscriptions = createSearchSubscriptionGate(
  process.env.REQUIRED_SUB_BOT_CHANNELS,
)
