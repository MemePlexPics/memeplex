import 'dotenv/config'
import { TG_API_PAGE_LIMIT, TG_API_RATE_LIMIT } from '../../../constants'
import { delay, getDbConnection } from '../../../utils'
import process from 'process'
import { setChannelUnavailable } from '.'
import { insertChannelSuggestion } from '../../../utils/mysql-queries'
import type { Logger } from 'winston'
import type { TAmqpImageDataChannelMessage } from '../../types'
import { PhotoCaptionGroups } from '../../utils/photoCaptions'
import type { CaptionedPhoto } from '../../utils/photoCaptions'
import { telegramHistoryResponseSchema } from '../../../schemas/backendResponses'
import { parseJsonResponse } from '../../../schemas/json'

export const getMessagesAfter = async function* (
  channelName: string,
  timestamp: number,
  withText: number,
  logger: Logger,
): AsyncGenerator<TAmqpImageDataChannelMessage, void, unknown> {
  let pageNumber = 0
  const photos = new PhotoCaptionGroups(Boolean(withText))
  const chats: Record<string, string> = {}
  const emitPhotos = async function* (
    batch: CaptionedPhoto[],
  ): AsyncGenerator<TAmqpImageDataChannelMessage> {
    for (const { message, sourceText } of batch) {
      const photoId = message.media?.photo?.id
      if (!photoId) continue
      const forwardedFrom = chats[String(message.fwd_from?.from_id)]
      if (forwardedFrom) {
        const db = await getDbConnection()
        try {
          await insertChannelSuggestion(db, forwardedFrom)
        } finally {
          await db.close()
        }
      }
      yield { channelName, messageId: message.id, photoId, date: message.date, sourceText }
    }
  }
  loop: while (true) {
    const url =
      process.env.TG_API_ENDPOINT +
      '/messages.getHistory/?data[peer]=@' +
      channelName +
      '&data[limit]=' +
      TG_API_PAGE_LIMIT +
      '&data[add_offset]=' +
      pageNumber * TG_API_PAGE_LIMIT
    logger.verbose(`checking https://t.me/${channelName}`)
    const response = await fetch(url)
    const responseJson = await parseJsonResponse(telegramHistoryResponseSchema, response)
    if (responseJson.success === false) {
      const isDeleted =
        responseJson.errors.length &&
        responseJson.errors[0].exception === 'danog\\MadelineProto\\PeerNotInDbException'
      if (isDeleted) {
        await setChannelUnavailable(channelName)
        throw new Error(`❌ Channel ${channelName} is not available`)
      }
      const errorMessage = responseJson.errors[0].message
      const isInvalid = ['CHANNEL_PRIVATE', 'CHANNEL_INVALID'].includes(errorMessage)
      if (isInvalid) {
        await setChannelUnavailable(channelName)
        throw new Error(`❌ Channel ${channelName} is: ${errorMessage} (Telegram exception)`)
      }
      throw new Error(`❌ ${channelName} ${timestamp} ${JSON.stringify(responseJson.errors)}`)
    }
    if (responseJson.response.messages.length === 0) {
      yield* emitPhotos(photos.flush())
      logger.error(`Channel @${channelName} is empty`)
      break loop
    }
    for (const chat of responseJson.response.chats) {
      if (!chat.broadcast || !chat.username) continue
      chats['-100' + chat.id] = chat.username
    }
    for (const message of responseJson.response.messages) {
      if (!('date' in message)) continue
      if (message.date <= timestamp) {
        // assuming they are ordered by message.date, decreasing
        yield* emitPhotos(photos.push(message, false))
        if (!photos.hasPendingPhotos) {
          yield* emitPhotos(photos.flush())
          break loop
        }
        continue
      }
      yield* emitPhotos(photos.push(message))
    }
    pageNumber++
    await delay(TG_API_RATE_LIMIT)
  }
}
