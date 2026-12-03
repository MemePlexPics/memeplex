const CACHE_TTL = 30 * 24 * 60 * 60 * 1000

export const createSubscriptionCache = () => {
  const subscriptions = new Map<string, number>()
  let pruneAt = Date.now() + CACHE_TTL

  return {
    prune(now: number) {
      if (now < pruneAt) return
      for (const [key, expiresAt] of subscriptions) {
        if (expiresAt <= now) subscriptions.delete(key)
      }
      pruneAt = now + CACHE_TTL
    },
    has(key: string, now: number) {
      if ((subscriptions.get(key) ?? 0) > now) return true
      subscriptions.delete(key)
      return false
    },
    add(key: string) {
      subscriptions.set(key, Date.now() + CACHE_TTL)
    },
  }
}
