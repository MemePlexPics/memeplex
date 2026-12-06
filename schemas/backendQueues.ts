import { z } from 'zod'

export const imageDataMessageSchema = z.object({
  channelName: z.string(),
  messageId: z.number().int(),
  photoId: z.number(),
  date: z.number(),
  sourceText: z.string().optional(),
})

export const imageFileMessageSchema = imageDataMessageSchema.extend({ fileName: z.string() })
export const indexedSuggestionMessageSchema = z.object({ publishedId: z.number().int() })
export const memeEntitySchema = z.object({
  timestamp: z.number(),
  fileName: z.string(),
  channelName: z.string(),
  messageId: z.number().int(),
  date: z.number(),
  eng: z.string(),
})
export const nlpMessageSchema = z.object({
  memeId: z.string(),
  memeData: memeEntitySchema,
  matchedKeywords: z.array(z.string()),
})
export const distributionMessageSchema = z.object({
  userId: z.number().int(),
  memeId: z.string(),
  document: memeEntitySchema.pick({ fileName: true, channelName: true, messageId: true }),
  keywords: z.array(z.string()),
  topicIds: z.array(z.number().int()),
  topicKeywords: z.record(z.string(), z.number().int()),
  channelIdsByKeyword: z.record(z.string(), z.array(z.number().int())),
  channelIdsByTopic: z.record(z.string(), z.array(z.number().int())),
  channelIds: z.array(z.number().int()),
})
export const proxyMessageSchema = z.object({
  action: z.literal('add'),
  proxy: z.object({
    address: z.templateLiteral([z.string(), ':', z.number()]),
    protocol: z.string().min(1),
    speed: z.number().nullable().optional(),
  }),
})
