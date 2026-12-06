import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { randomUUID } from 'node:crypto'
import { setTimeout as delay } from 'node:timers/promises'
import type { Telegram } from 'telegraf'
import type { CallbackQuery } from 'telegraf/typings/core/types/typegram'
import type { Recipient } from './broadcaster'
import type { z } from 'zod'
import { broadcastRequestSchema, broadcastDecisionSchema } from '../schemas/broadcast'
import { parseJson } from '../schemas/json'
import { hasErrorCode } from './hasErrorCode'

const prefix = 'broadcast:'
const lifetimeMs = 24 * 60 * 60 * 1000
export const interactiveDirectory = () => resolve('data/broadcasts/interactive')

type Request = z.infer<typeof broadcastRequestSchema>

async function preserveSkipDecision(
  directory: string,
  recipient: Recipient,
  onSkip?: (recipient: Recipient) => Promise<void>,
) {
  if (!onSkip) return
  try {
    const decision = parseJson(broadcastDecisionSchema, await readFile(join(directory, 'decision.json'), 'utf8'))
    if (decision.action === 'skip') await onSkip(recipient)
  } catch (error) {
    if (!hasErrorCode(error, 'ENOENT')) throw error
  }
}

// Called by the running bot before its normal session and callback handlers.
export async function handleBroadcastCallback(
  telegram: Telegram,
  query: CallbackQuery,
): Promise<boolean> {
  if (!('data' in query) || !query.data.startsWith(prefix)) return false
  const match = /^broadcast:([0-9a-f-]{36}):(send|skip)$/.exec(query.data)
  if (!match) {
    await telegram.answerCbQuery(query.id, 'Invalid broadcast button.')
    return true
  }
  const directory = join(interactiveDirectory(), match[1])
  let request: Request
  try {
    request = parseJson(broadcastRequestSchema, await readFile(join(directory, 'request.json'), 'utf8'))
  } catch (error) {
    if (!hasErrorCode(error, 'ENOENT')) throw error
    await telegram.answerCbQuery(query.id, 'This broadcast prompt is no longer active.')
    return true
  }
  if (query.from.id !== request.adminId || query.message?.chat.id !== request.adminId) {
    await telegram.answerCbQuery(query.id, 'Only the selected broadcast admin can decide.')
    return true
  }
  if (Date.now() >= request.expiresAt) {
    await telegram.answerCbQuery(query.id, 'This broadcast prompt has expired.')
    return true
  }
  const claim = join(directory, 'claimed')
  try {
    await mkdir(claim)
  } catch (error) {
    if (!hasErrorCode(error, 'EEXIST') && !hasErrorCode(error, 'ENOENT')) throw error
    await telegram.answerCbQuery(query.id, 'This prompt was already decided or has ended.')
    return true
  }
  try {
    // Publish a complete decision atomically; the CLI never sees a partial JSON file.
    await writeFile(join(claim, 'decision.json'), JSON.stringify({ action: match[2] }), {
      mode: 0o600,
    })
    await rename(join(claim, 'decision.json'), join(directory, 'decision.json'))
  } catch (error) {
    await rm(claim, { recursive: true, force: true })
    throw error
  }
  await telegram.answerCbQuery(query.id, match[2] === 'send' ? 'Send approved.' : 'Skip selected.')
  return true
}

export function createInteractiveReview(
  telegram: Telegram,
  admin: Recipient,
  signal: AbortSignal,
  onSkip?: (recipient: Recipient) => Promise<void>,
) {
  let prompt: { id: number; text: string } | undefined
  return {
    approve: async (recipient: Recipient, position: number): Promise<boolean> => {
      signal.throwIfAborted()
      const token = randomUUID()
      const directory = join(interactiveDirectory(), token)
      const expiresAt = Date.now() + lifetimeMs
      await mkdir(directory, { recursive: true, mode: 0o700 })
      try {
        await writeFile(
          join(directory, 'request.json'),
          JSON.stringify({ adminId: admin.id, expiresAt }),
          { mode: 0o600 },
        )
        const activity =
          recipient.interactions === undefined
            ? ''
            : `Total interactions: ${recipient.interactions}\n`
        const text = `Recipient ${position}: ${recipient.user}\nTelegram ID: ${recipient.id}\n${activity}Send the broadcast to this user?`
        const message = await telegram.sendMessage(admin.id, text, {
          reply_markup: {
            inline_keyboard: [
              [
                { text: 'Send', callback_data: `${prefix}${token}:send` },
                { text: 'Skip', callback_data: `${prefix}${token}:skip` },
              ],
            ],
          },
        })
        prompt = { id: message.message_id, text }
        while (Date.now() < expiresAt) {
          signal.throwIfAborted()
          try {
            const decision = parseJson(
              broadcastDecisionSchema,
              await readFile(join(directory, 'decision.json'), 'utf8'),
            )
            if (decision.action === 'skip') await onSkip?.(recipient)
            await telegram.editMessageReplyMarkup(admin.id, prompt.id, undefined, {
              inline_keyboard: [],
            })
            return decision.action === 'send'
          } catch (error) {
            if (!hasErrorCode(error, 'ENOENT')) throw error
          }
          await delay(250, undefined, { signal })
        }
        throw new Error('Interactive prompt expired after 24 hours')
      } finally {
        try {
          // Preserve an accepted Skip even if cancellation interrupts the wait.
          await preserveSkipDecision(directory, recipient, onSkip)
        } finally {
          await rm(directory, { recursive: true, force: true })
        }
      }
    },
    report: async (_recipient: Recipient, status: 'sent' | 'failed' | 'skipped') => {
      if (!prompt) return
      await telegram.editMessageText(
        admin.id,
        prompt.id,
        undefined,
        `${prompt.text}\n\nResult: ${status}.`,
        { reply_markup: { inline_keyboard: [] } },
      )
      prompt = undefined
    },
  }
}
