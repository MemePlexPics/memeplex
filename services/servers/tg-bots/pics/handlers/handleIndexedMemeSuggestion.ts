import amqplib from 'amqplib'
import { eq } from 'drizzle-orm'
import { AMQP_INDEXED_SUGGESTED_MEME_TO_BOT_CHANNEL } from '../../../../../constants/amqpChannels'
import type { Telegraf } from 'telegraf'
import type { TTelegrafContext } from '../types'
import { getDbConnection } from '../../../../../utils'
import { botMemeSuggestions } from '../../../../../db/schema'
import { indexedSuggestionMessageSchema } from '../../../../../schemas/backendQueues'
import { parseQueueMessage } from '../../../../utils/parseQueueMessage'
import { getTranslation } from '../i18n'
import { getUserLanguage } from '../i18n/userLanguage'

export const handleIndexedMemeSuggestion = async (bot: Telegraf<TTelegrafContext>) => {
  const amqp = await amqplib.connect(process.env.AMQP_ENDPOINT)
  const indexedMemeSuggestionCh = await amqp.createChannel()
  await indexedMemeSuggestionCh.assertQueue(AMQP_INDEXED_SUGGESTED_MEME_TO_BOT_CHANNEL, {
    durable: true,
  })
  await indexedMemeSuggestionCh.prefetch(1)

  indexedMemeSuggestionCh.consume(AMQP_INDEXED_SUGGESTED_MEME_TO_BOT_CHANNEL, async msg => {
    if (msg === null) {
      return
    }
    const payload = parseQueueMessage(indexedSuggestionMessageSchema, msg, indexedMemeSuggestionCh)
    if (!payload) return
    const db = await getDbConnection()
    const [memeSuggestion] = await db
      .select()
      .from(botMemeSuggestions)
      .where(eq(botMemeSuggestions.publishedId, payload.publishedId))
    const language = await getUserLanguage(db, memeSuggestion.userId)
    await db.close()
    await bot.telegram.sendMessage(
      memeSuggestion.userId,
      getTranslation(language).message.memeSuggestionIndexed(),
      {
        reply_parameters: {
          message_id: memeSuggestion.messageId,
        },
      },
    )
    indexedMemeSuggestionCh.ack(msg)
  })
}
