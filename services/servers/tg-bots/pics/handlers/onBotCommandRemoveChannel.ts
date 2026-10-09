import type { CommandContextExtn } from 'telegraf/typings/telegram-types'
import type { TTelegrafContext } from '../types'
import { canRemoveChannel, parseRemoveChannel } from '../utils/adminCommands'
import { getTranslation } from '../i18n'
import { getDbConnection } from '../../../../../utils/getDbConnection'
import { selectChannel } from '../../../../../utils/mysql-queries/selectChannel'
import { updateChannelAvailability } from '../../../../../utils/mysql-queries/updateChannelAvailability'
import { logUserAction } from '../utils/logUserAction'

export async function onBotCommandRemoveChannel(ctx: TTelegrafContext & CommandContextExtn) {
  if (!canRemoveChannel(ctx.from?.id, ctx.chat?.id)) return
  const messages = getTranslation(ctx.from.language_code).message.removeChannel
  const name = parseRemoveChannel(ctx.payload)
  if (!name) return ctx.reply(messages.usage())

  const db = await getDbConnection()
  let reply: string
  try {
    const channel = await selectChannel(db, name)
    if (!channel) {
      reply = messages.notFound(name)
    } else if (channel.status === 'DISABLED') {
      reply = messages.alreadyRemoved(channel.name)
    } else {
      await updateChannelAvailability(db, { name: channel.name, status: 'DISABLED' })
      await logUserAction(ctx, { action: 'remove_channel', channel: channel.name })
      reply = messages.removed(channel.name)
    }
  } finally {
    await db.close()
  }
  return ctx.reply(reply)
}
