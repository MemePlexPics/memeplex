import { z } from 'zod'

const name = z.string().min(1)
const state = z.union([z.literal(0), z.literal(1)])

export const adminCredentialsSchema = z.object({ password: z.string().min(1) })
export const suggestChannelBodySchema = z.object({ channel: z.string().regex(/^[a-z0-9_]{5,32}$/i) })
export const channelBodySchema = z.object({ channel: name })
export const usernameBodySchema = z.object({ username: name })
export const blacklistBodySchema = z.object({ words: z.string().min(1) })
export const channelStateBodySchema = channelBodySchema.extend({ state })
export const memeStateBodySchema = z.object({ id: name, state })
export const channelPostBodySchema = z.object({
  channel: z.object({
    name,
    langs: z.array(z.string()).optional(),
    withText: z.union([z.boolean().transform(Number), state]),
  }),
})
export const featuredChannelBodySchema = usernameBodySchema.extend({
  title: z.string().min(1),
  comment: z.string().nullable().optional(),
  timestamp: z.number(),
})
export const premiumBodySchema = usernameBodySchema.extend({ untilDate: z.iso.date() })
