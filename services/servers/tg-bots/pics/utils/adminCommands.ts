import type { BotCommand } from 'telegraf/typings/core/types/typegram'
import type { ExtraSetMyCommands } from 'telegraf/typings/telegram-types'
import type { Translation } from '../i18n/types'

// @klntsky: use the stable Telegram ID rather than a mutable username.
export const BOT_OWNER_ID = 456037800

export const canRemoveChannel = (userId?: number, chatId?: number): boolean =>
  userId === BOT_OWNER_ID && chatId === BOT_OWNER_ID

export function parseRemoveChannel(payload: string): string | undefined {
  const value = payload.trim()
  const username = /^@([a-z0-9_]{5,32})$/i.exec(value)?.[1]
  if (username) return username
  if (/\s/.test(value)) return undefined
  const link = /^(?:www\.)?(?:t\.me|telegram\.me)\//i.test(value) ? `https://${value}` : value
  let url: URL
  try {
    url = new URL(link)
  } catch {
    return undefined
  }
  if (
    !['http:', 'https:'].includes(url.protocol) ||
    !['t.me', 'telegram.me'].includes(url.hostname.replace(/^www\./, '')) ||
    url.username ||
    url.password ||
    url.port
  )
    return undefined
  // Public channel, post, and web-preview links all identify the same channel.
  return /^\/(?:s\/)?([a-z0-9_]{5,32})(?:\/[1-9]\d*)?\/?$/i.exec(url.pathname)?.[1]
}

export function getBotCommandRegistrations(
  translation: Pick<Translation, 'command'>,
  languageCode: string,
): { commands: BotCommand[]; options: ExtraSetMyCommands }[] {
  const commands: BotCommand[] = [
    { command: 'menu', description: translation.command.callCurrentMenu() },
    { command: 'get_latest', description: translation.command.getLatest() },
    { command: 'suggest_channel', description: translation.command.suggestChannel() },
    { command: 'help', description: translation.command.help() },
    { command: 'stats', description: translation.command.stats() },
  ]
  return [
    { commands, options: { scope: { type: 'default' }, language_code: languageCode } },
    {
      commands: [
        ...commands,
        { command: 'remove_channel', description: translation.command.removeChannel() },
      ],
      options: { scope: { type: 'chat', chat_id: BOT_OWNER_ID }, language_code: languageCode },
    },
  ]
}
