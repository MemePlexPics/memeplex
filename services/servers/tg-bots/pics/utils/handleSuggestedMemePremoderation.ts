import type { CallbackQuery, Update } from 'telegraf/typings/core/types/typegram'
import type { TTelegrafContext } from '../types'
import { ECallback, EMemeSuggestionCallback, memeSuggestionStatusByAction } from '../constants'
import { Markup } from 'telegraf'
import { getTelegramUser } from '../../utils'
import { getDbConnection } from '../../../../../utils'
import { botMemeSuggestions } from '../../../../../db/schema'
import { eq } from 'drizzle-orm'
import { telegramChat } from '../../../../../constants'
import { getPublicationCaption } from '../../../../utils/photoCaptions'

export const handleSuggestedMemePremoderation = async <GAction extends EMemeSuggestionCallback>(
  ctx: TTelegrafContext<Update.CallbackQueryUpdate<CallbackQuery>>,
  action: GAction,
  suggestionId: number,
) => {
  const { user } = getTelegramUser(ctx.from)
  const db = await getDbConnection()
  const [suggestedMeme] = await db
    .select()
    .from(botMemeSuggestions)
    .where(eq(botMemeSuggestions.id, suggestionId))
  if (
    action === EMemeSuggestionCallback.APPROVE ||
    action === EMemeSuggestionCallback.APPROVE_WITHOUT_TEXT
  ) {
    const publicationChat = telegramChat.memes
    if (publicationChat === undefined) {
      await db.close()
      throw new Error('TELEGRAM_CHAT_MEME_PUBLICATION is required')
    }
    const message = ctx.callbackQuery.message
    const moderationCaption = message && 'photo' in message ? message.caption ?? null : undefined
    const caption = getPublicationCaption(
      action === EMemeSuggestionCallback.APPROVE,
      suggestedMeme.text,
      moderationCaption,
    )
    const publishedMessage = await ctx.telegram.sendPhoto(
      publicationChat,
      suggestedMeme.fileId,
      {
        caption,
      },
    )
    await ctx.editMessageReplyMarkup({
      inline_keyboard: [[Markup.button.callback(`✅ by ${user}`, ECallback.IGNORE)]],
    })
    await db
      .update(botMemeSuggestions)
      .set({ publishedId: publishedMessage.message_id })
      .where(eq(botMemeSuggestions.id, suggestionId))
  } else if (action === EMemeSuggestionCallback.DECLINE) {
    await ctx.editMessageReplyMarkup({
      inline_keyboard: [[Markup.button.callback(`❌ by ${user}`, ECallback.IGNORE)]],
    })
  }
  await db
    .update(botMemeSuggestions)
    .set({
      status: memeSuggestionStatusByAction[action],
    })
    .where(eq(botMemeSuggestions.id, suggestionId))
  await db.close()
}
