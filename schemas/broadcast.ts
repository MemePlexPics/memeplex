import { z } from 'zod'

const recipientError = 'Recipients must have unique positive IDs, stored usernames, and valid interaction counts'
export const recipientSchema = z.object({
  id: z.number({ error: recipientError }).int({ error: recipientError }).positive({ error: recipientError }),
  user: z.string({ error: recipientError }),
  interactions: z.number({ error: recipientError }).int({ error: recipientError }).nonnegative({ error: recipientError }).optional(),
})

export const broadcastSchema = z.object({
  version: z.literal(1),
  id: z.string().min(1),
  text: z.string(),
  image: z.object({
    filename: z.string().min(1),
    base64: z.string().min(1).regex(/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/),
  }).optional(),
  recipients: z.array(recipientSchema),
  notifiedUserIds: z.array(z.number().int()).optional(),
  pendingUserIds: z.array(z.number().int()).optional(),
  repeatUserIds: z.array(z.number().int()).optional(),
  skippedUserIds: z.array(z.number().int()).optional(),
}).superRefine((broadcast, ctx) => {
  if (!/\S/.test(broadcast.text) && !broadcast.image) {
    ctx.addIssue({ code: 'custom', message: 'Post fixture is empty' })
  }
  const limit = broadcast.image ? 1024 : 4096
  let characters = 0
  for (const _character of broadcast.text) {
    characters++
    if (characters > limit) {
      ctx.addIssue({ code: 'custom', message: `Post exceeds ${limit} characters` })
      break
    }
  }
  if (broadcast.image) {
    const base64 = broadcast.image.base64
    const padding = base64.endsWith('==') ? 2 : base64.endsWith('=') ? 1 : 0
    if ((base64.length / 4) * 3 - padding > 10 * 1024 * 1024) {
      ctx.addIssue({ code: 'custom', path: ['image'], message: 'Image exceeds 10 MB' })
    }
  }
  const userIds = new Set<number>()
  for (const recipient of broadcast.recipients) userIds.add(recipient.id)
  if (userIds.size !== broadcast.recipients.length) {
    ctx.addIssue({ code: 'custom', path: ['recipients'], message: recipientError })
  }
  for (const key of ['notifiedUserIds', 'pendingUserIds', 'repeatUserIds', 'skippedUserIds'] as const) {
    const ids = broadcast[key]
    if (ids && (new Set(ids).size !== ids.length || ids.some(id => !userIds.has(id)))) {
      ctx.addIssue({ code: 'custom', path: [key], message: `Invalid ${key} in broadcast` })
    }
  }
})

export const broadcastLogSchema = z.object({
  broadcastId: z.string().min(1),
  userId: z.number().int().positive(),
  event: z.enum(['attempt', 'sent', 'failed', 'retry', 'approved', 'skipped']),
})
export const broadcastLogRecordSchema = broadcastLogSchema.omit({ broadcastId: true }).extend({
  user: z.string(),
  position: z.number(),
  attempt: z.number(),
  messageId: z.number().optional(),
  error: z.string().optional(),
  retryAfterSeconds: z.number().optional(),
})
export const broadcastRequestSchema = z.object({
  adminId: z.number().int().positive(),
  expiresAt: z.number().int().nonnegative(),
})
export const broadcastDecisionSchema = z.object({ action: z.enum(['send', 'skip']) })
