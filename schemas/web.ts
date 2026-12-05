import { z } from 'zod'

export const memeSchema = z.object({
  id: z.string(),
  fileName: z.string(),
  channel: z.string(),
  messageId: z.number(),
  text: z.object({ eng: z.string() }),
})

export type Meme = z.infer<typeof memeSchema>

export const memeSearchSchema = z.object({
  result: z.array(memeSchema),
  total: z.number(),
  totalPages: z.number(),
})

export const latestMemesSchema = memeSearchSchema.extend({
  from: z.number().optional(),
  to: z.number().optional(),
})

export const channelSchema = z.object({
  name: z.string(),
  status: z.enum(['NOT_AVAILABLE', 'DISABLED']).nullable(),
})

export const channelListSchema = z.object({
  result: z.array(channelSchema),
  totalPages: z.number(),
})

export const channelSuggestionListSchema = z.object({
  result: z.array(channelSchema.pick({ name: true })),
  totalPages: z.number(),
})

export const featuredChannelSummarySchema = z.object({
  username: z.string(),
  title: z.string(),
})

export type FeaturedChannelSummary = z.infer<typeof featuredChannelSummarySchema>

export const featuredChannelSchema = featuredChannelSummarySchema.extend({
  timestamp: z.number(),
  comment: z.string().nullable(),
})

export const featuredChannelResponseSchema = z.array(featuredChannelSchema).min(1)

export const featuredChannelListSchema = z.object({
  result: z.array(featuredChannelSummarySchema),
})

export const blacklistSchema = z.object({ words: z.string() })

export const searchPreferencesSchema = z.object({ englishOnly: z.boolean() })
