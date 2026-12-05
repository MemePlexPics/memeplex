jest.mock('../constants', () => ({ telegramChat: { premoderation: -100 } }))
jest.mock('../services/servers/tg-bots/pics/utils', () => ({
  enterToState: jest.fn(),
  handleTopicKeywordAction: jest.fn(),
  handleKeywordAction: jest.fn(),
  handleTopicAction: jest.fn(),
  handleMemePost: jest.fn(),
  handleSuggestedMemePremoderation: jest.fn(),
}))
jest.mock('../services/servers/tg-bots/pics/handlers', () => ({
  onBotCommandGetLatest: jest.fn(),
  onBotRecieveText: jest.fn(),
}))
jest.mock('../services/servers/tg-bots/pics/states', () => ({}))
jest.mock('../services/servers/tg-bots/pics/utils/requireSearchSubscriptions', () => ({
  requireSearchSubscriptions: jest.fn(async () => true),
}))
jest.mock('../utils', () => ({ InfoMessage: class InfoMessage extends Error {} }))
jest.mock('../utils/mysql-queries', () => ({}))

import { handleCallbackQuery } from '../services/servers/tg-bots/pics/utils/handleCallbackQuery'
import { keywordSettingsState } from '../services/servers/tg-bots/pics/states/keywordSettingsState'
import {
  ECallback,
  EKeywordAction,
  EKeywordSettingKeywordType,
  EMemeSuggestionCallback,
} from '../services/servers/tg-bots/pics/constants'
import {
  handleKeywordAction,
  handleTopicAction,
  handleTopicKeywordAction,
  handleMemePost,
  handleSuggestedMemePremoderation,
} from '../services/servers/tg-bots/pics/utils'
import { onBotCommandGetLatest } from '../services/servers/tg-bots/pics/handlers'

const context = (data: string, chatId = 1) => ({
  chat: { id: chatId },
  update: { callback_query: { data } },
  session: { channel: { id: -100200 } },
}) as unknown as Parameters<typeof handleCallbackQuery>[0]

beforeEach(() => jest.clearAllMocks())

it.each([
  `${ECallback.KEY}|invalid|-100200|1`,
  `${ECallback.KEY}|${EKeywordAction.DELETE}|-100200|NaN`,
  `${ECallback.GROUP}|${EKeywordAction.DELETE}||1`,
  `${ECallback.TOPIC_KEYWORD}|${EKeywordAction.SUBSCRIBE}|-100200|1`,
  `${ECallback.POST}|-100200|`,
  `${ECallback.POST}|-100200|meme|unexpected`,
  `${ECallback.LATEST}|invalid`,
])('rejects malformed callback %s before publishing or changing subscriptions', async data => {
  await expect(handleCallbackQuery(context(data))).rejects.toThrow()
  expect(handleKeywordAction).not.toHaveBeenCalled()
  expect(handleTopicAction).not.toHaveBeenCalled()
  expect(handleTopicKeywordAction).not.toHaveBeenCalled()
  expect(handleMemePost).not.toHaveBeenCalled()
  expect(onBotCommandGetLatest).not.toHaveBeenCalled()
})

it.each([
  `invalid|10`,
  `${EMemeSuggestionCallback.APPROVE}|Infinity`,
  `${EMemeSuggestionCallback.DECLINE}|10|11`,
])('rejects malformed moderation callback %s before changing a suggestion', async data => {
  await expect(handleCallbackQuery(context(data, -100))).rejects.toThrow()
  expect(handleSuggestedMemePremoderation).not.toHaveBeenCalled()
})

it('preserves negative channel IDs and exact subscription IDs after validation', async () => {
  const ctx = context(`${ECallback.TOPIC_KEYWORD}|${EKeywordAction.SUBSCRIBE}|-100200|12|34`)
  await handleCallbackQuery(ctx)
  expect(handleTopicKeywordAction).toHaveBeenCalledWith(ctx, EKeywordAction.SUBSCRIBE, -100200, 12, 34)
})

it('keeps state-specific keyword callbacks out of the global callback decoder', async () => {
  const data = `${EKeywordSettingKeywordType.KEYWORD}|${EKeywordAction.DELETE}|12`
  const ctx = context(data)
  await handleCallbackQuery(ctx, keywordSettingsState.onCallback)
  expect(handleKeywordAction).toHaveBeenCalledWith(ctx, EKeywordAction.DELETE, -100200, 12, false)
})

it('rejects invalid state-specific subscription IDs instead of passing NaN to a mutation', async () => {
  const data = `${EKeywordSettingKeywordType.TOPIC_KEYWORD}|${EKeywordAction.DELETE}|12|NaN`
  await expect(handleCallbackQuery(context(data), keywordSettingsState.onCallback)).rejects.toThrow()
  expect(handleTopicKeywordAction).not.toHaveBeenCalled()
})
