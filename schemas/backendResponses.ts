import { z } from 'zod'

export const latestFiltersSchema = z.object({
  channel: z.array(z.string()).optional(),
  not: z.object({ state: z.literal(1).nullable().optional() }).optional(),
}).nullable()

const telegramFailureSchema = z.object({
  ok: z.literal(false),
  error_code: z.number().int(),
  description: z.string(),
})
export const telegramChatResponseSchema = z.discriminatedUnion('ok', [
  telegramFailureSchema,
  z.object({
    ok: z.literal(true),
    result: z.object({
      photo: z.object({ small_file_id: z.string() }).optional(),
    }),
  }),
])
export const telegramFileResponseSchema = z.discriminatedUnion('ok', [
  telegramFailureSchema,
  z.object({
    ok: z.literal(true),
    result: z.object({ file_path: z.string().optional() }),
  }),
])

export const historyMessageSchema = z.object({
  id: z.number().int(),
  date: z.number(),
  message: z.string().optional(),
  grouped_id: z.union([z.string(), z.number()]).nullable().optional(),
  media: z.object({ photo: z.object({ id: z.number().optional() }).optional() }).optional(),
  fwd_from: z.object({ from_id: z.union([z.string(), z.number()]).optional() }).optional(),
})
export const telegramHistoryResponseSchema = z.discriminatedUnion('success', [
  z.object({
    success: z.literal(false),
    errors: z.array(z.object({ exception: z.string().optional(), message: z.string() })).min(1),
  }),
  z.object({
    success: z.literal(true),
    response: z.object({
      messages: z.array(z.union([
        z.object({ _: z.literal('messageEmpty'), id: z.number().int() }),
        historyMessageSchema,
      ])),
      chats: z.array(z.object({
        id: z.number().int(),
        broadcast: z.boolean().optional(),
        username: z.string().optional(),
      })),
    }),
  }),
])

export const ocrResponseSchema = z.object({
  IsErroredOnProcessing: z.boolean(),
  ErrorMessage: z.union([z.string(), z.array(z.string())]).nullish(),
  ParsedResults: z.array(z.object({ ParsedText: z.string() })).optional(),
})

export const telegramErrorSchema = z.object({
  response: z.object({
    error_code: z.number().int(),
    parameters: z.object({ retry_after: z.number().nonnegative().optional() }).optional(),
  }),
})
