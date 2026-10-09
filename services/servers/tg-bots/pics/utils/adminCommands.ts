import type { BotCommand } from 'telegraf/typings/core/types/typegram'
import type { ExtraSetMyCommands } from 'telegraf/typings/telegram-types'
import type { Translation } from '../i18n/types'

// @klntsky: use the stable Telegram ID rather than a mutable username.
export const BOT_OWNER_ID = 456037800

export const canRemoveChannel = (userId?: number, chatId?: number): boolean =>
  userId === BOT_OWNER_ID && chatId === BOT_OWNER_ID

export const parseRemoveChannel = (payload: string): string | undefined =>
  /^@([a-z0-9_]{5,32})$/i.exec(payload.trim())?.[1]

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
