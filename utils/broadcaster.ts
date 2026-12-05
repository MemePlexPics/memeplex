import type { z } from 'zod'
import { broadcastSchema, recipientSchema } from '../schemas/broadcast'
import { telegramErrorSchema } from '../schemas/backendResponses'

export type Recipient = z.infer<typeof recipientSchema>
export type Broadcast = z.infer<typeof broadcastSchema>
export type Selection = { test?: string; from?: string; to?: string }

function position(value: string | undefined): number | undefined {
  if (value === undefined) return undefined
  if (!/^[1-9]\d*$/.test(value) || !Number.isSafeInteger(Number(value))) {
    throw new Error('Range positions must be positive, 1-based integers')
  }
  return Number(value)
}

export function validateSelection(options: Selection) {
  const from = position(options.from)
  const to = position(options.to)
  if (from !== undefined && to !== undefined && from > to) {
    throw new Error('--from must be less than or equal to --to')
  }
  if (options.test !== undefined) {
    if (!/^@[a-zA-Z0-9_]+$/.test(options.test)) throw new Error('--test requires @username')
    if (from !== undefined || to !== undefined)
      throw new Error('--test cannot be combined with ranges')
  }
}

export function selectRecipients(users: Recipient[], options: Selection): Recipient[] {
  validateSelection(options)
  if (options.test !== undefined) {
    const matches = users.filter(user => user.user.toLowerCase() === options.test!.toLowerCase())
    if (matches.length !== 1)
      throw new Error(`Expected one stored user matching ${options.test}; found ${matches.length}`)
    return matches
  }
  const from = position(options.from) ?? 1
  const to = position(options.to) ?? users.length
  if (
    (options.from !== undefined && from > users.length) ||
    (options.to !== undefined && to > users.length)
  ) {
    throw new Error(`Range exceeds total users (${users.length})`)
  }
  return users.slice(from - 1, to)
}

export function validateBroadcast(value: unknown): Broadcast {
  return broadcastSchema.parse(value)
}

export function remainingRecipients(broadcast: Broadcast, users: Recipient[]): Recipient[] {
  const notified = new Set([
    ...(broadcast.notifiedUserIds ?? []),
    ...(broadcast.pendingUserIds ?? []),
  ])
  const repeat = new Set(broadcast.repeatUserIds ?? [])
  const skipped = new Set(broadcast.skippedUserIds ?? [])
  return users.filter(
    user => !skipped.has(user.id) && (repeat.has(user.id) || !notified.has(user.id)),
  )
}

export type LogRecord = {
  event: 'attempt' | 'sent' | 'failed' | 'retry' | 'approved' | 'skipped'
  userId: number
  user: string
  position: number
  attempt: number
  messageId?: number
  error?: string
  retryAfterSeconds?: number
}

export async function submitBroadcast(
  broadcast: Broadcast,
  recipients: Recipient[],
  dependencies: {
    send: (recipient: Recipient) => Promise<{ message_id: number }>
    log: (record: LogRecord) => Promise<void>
    sleep: (ms: number) => Promise<void>
    approve?: (recipient: Recipient, position: number) => Promise<boolean>
    report?: (recipient: Recipient, status: 'sent' | 'failed' | 'skipped') => Promise<void>
    beforeSend?: (recipient: Recipient) => Promise<void>
    afterSend?: (recipient: Recipient) => Promise<void>
    afterFailure?: (recipient: Recipient, error: unknown) => Promise<void>
    afterSkip?: (recipient: Recipient) => Promise<void>
  },
) {
  const result = { sent: 0, failed: 0, skipped: 0, attempts: 0 }
  const positions = new Map(broadcast.recipients.map((user, i) => [user.id, i + 1]))
  for (const recipient of recipients) {
    if (dependencies.approve) {
      const approved = await dependencies.approve(recipient, positions.get(recipient.id)!)
      if (!approved) await dependencies.afterSkip?.(recipient)
      await dependencies.log({
        event: approved ? 'approved' : 'skipped',
        userId: recipient.id,
        user: recipient.user,
        position: positions.get(recipient.id)!,
        attempt: 0,
      })
      if (!approved) {
        result.skipped++
        await dependencies.report?.(recipient, 'skipped')
        continue
      }
    }
    let status: 'sent' | 'failed' = 'failed'
    await dependencies.beforeSend?.(recipient)
    for (let attempt = 1; attempt <= 4; attempt++) {
      const record = {
        userId: recipient.id,
        user: recipient.user,
        position: positions.get(recipient.id)!,
        attempt,
      }
      await dependencies.log({ ...record, event: 'attempt' })
      result.attempts++
      let message: { message_id: number }
      try {
        message = await dependencies.send(recipient)
      } catch (error) {
        const parsedError = telegramErrorSchema.safeParse(error)
        const response = parsedError.success ? parsedError.data.response : undefined
        const retryAfter = response?.parameters?.retry_after
        const description = error instanceof Error ? error.message : String(error)
        if (
          response?.error_code === 429 &&
          typeof retryAfter === 'number' &&
          Number.isFinite(retryAfter) &&
          retryAfter >= 0 &&
          attempt < 4
        ) {
          await dependencies.log({
            ...record,
            event: 'retry',
            error: description,
            retryAfterSeconds: retryAfter,
          })
          await dependencies.sleep((retryAfter + 1) * 1000)
          continue
        }
        await dependencies.afterFailure?.(recipient, error)
        await dependencies.log({ ...record, event: 'failed', error: description })
        result.failed++
        break
      }
      await dependencies.afterSend?.(recipient)
      // Delivery history is saved before logging or reporting the successful send.
      await dependencies.log({ ...record, event: 'sent', messageId: message.message_id })
      result.sent++
      status = 'sent'
      break
    }
    await dependencies.report?.(recipient, status)
    await dependencies.sleep(50)
  }
  return result
}
