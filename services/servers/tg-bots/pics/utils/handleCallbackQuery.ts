import {
  enterToState,
  handleTopicKeywordAction,
  handleKeywordAction,
  handleTopicAction,
  handleMemePost,
  handleSuggestedMemePremoderation,
} from '.'
import type { TState, TTelegrafContext } from '../types'
import { ECallback, ELatestAction } from '../constants'
import { isDataQuery } from '../typeguards'
import { buyPremiumState } from '../states'
import { onBotCommandGetLatest, onBotRecieveText } from '../handlers'
import type { CallbackQuery, Update } from 'telegraf/typings/core/types/typegram'
import { telegramChat } from '../../../../../constants'
import { requireSearchSubscriptions } from './requireSearchSubscriptions'
import {
  suggestionCallbackSchema,
  postCallbackSchema,
  keywordCallbackSchema,
  topicKeywordCallbackSchema,
  latestCallbackSchema,
} from '../../../../../schemas/backendCallbacks'

export const handleCallbackQuery = async (
  ctx: TTelegrafContext<Update.CallbackQueryUpdate<CallbackQuery>>,
  handler?: TState['onCallback'],
) => {
  if (!isDataQuery(ctx.update.callback_query)) return
  const callbackQuery = ctx.update.callback_query.data
  const [firstPartCb, ...restCb] = callbackQuery.split('|')
  if (ctx.chat?.id === telegramChat.premoderation) {
    if (firstPartCb === ECallback.IGNORE) {
      return
    }
    const [action, suggestionId] = suggestionCallbackSchema.parse([firstPartCb, ...restCb])
    await handleSuggestedMemePremoderation(ctx, action, suggestionId)
    return
  }
  const state = firstPartCb
  if (state === ECallback.IGNORE) {
    return
  }
  if (state === ECallback.POST) {
    const [channelId, memeId] = postCallbackSchema.parse(restCb)
    await handleMemePost(ctx, channelId, memeId)
    return
  }
  if (state === ECallback.KEY) {
    const [action, channelId, keywordId] = keywordCallbackSchema.parse(restCb)
    await handleKeywordAction(ctx, action, channelId, keywordId)
    return
  }
  if (state === ECallback.GROUP) {
    const [action, channelId, topicId] = keywordCallbackSchema.parse(restCb)
    await handleTopicAction(ctx, action, channelId, topicId)
    return
  }
  if (state === ECallback.TOPIC_KEYWORD) {
    const [action, channelId, keywordId, topicId] = topicKeywordCallbackSchema.parse(restCb)
    await handleTopicKeywordAction(ctx, action, channelId, keywordId, topicId)
    return
  }
  if (state === ECallback.PAY) {
    await enterToState(ctx, buyPremiumState)
    return
  }
  if (state === ECallback.SEARCH_NEXT_PAGE) {
    if (!(await requireSearchSubscriptions(ctx))) return
    if (!ctx.session.search.query) {
      throw new Error(
        `Requested more memes without query in a session: ${JSON.stringify(ctx.session.search, null, 2)}`,
      )
    }
    await onBotRecieveText(ctx, ctx.session.search.query)
    return
  }
  if (state === ECallback.LATEST) {
    const [action] = latestCallbackSchema.parse(restCb)
    if (action === ELatestAction.OLDER) {
      await onBotCommandGetLatest(ctx, false)
    } else {
      await onBotCommandGetLatest(ctx, true)
    }
    return
  }
  if (handler) await handler(ctx, callbackQuery)
}
