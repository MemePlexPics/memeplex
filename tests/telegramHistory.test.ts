jest.mock('../constants', () => ({ TG_API_PAGE_LIMIT: 100, TG_API_RATE_LIMIT: 0 }))
jest.mock('../utils', () => ({ delay: jest.fn().mockResolvedValue(undefined) }))
jest.mock('../utils/mysql-queries', () => ({ insertChannelSuggestion: jest.fn() }))
jest.mock('../services/tg-parser/utils', () => ({ setChannelUnavailable: jest.fn() }))

import type { Logger } from 'winston'
import { ZodError } from 'zod'
import { getMessagesAfter } from '../services/tg-parser/utils/getMessagesAfter'

const logger = { verbose: jest.fn(), error: jest.fn() } as unknown as Logger
const page = (messages: unknown[]) => new Response(JSON.stringify({
  success: true,
  response: { messages, chats: [] },
}))

async function collectMessages(withText = 1) {
  const messages = []
  for await (const message of getMessagesAfter('channel', 50, withText, logger)) {
    messages.push(message)
  }
  return messages
}

afterEach(() => jest.restoreAllMocks())

it.each([0, 1])('continues across empty entries and pages without losing album captions (withText=%s)', async withText => {
  jest.spyOn(globalThis, 'fetch')
    .mockResolvedValueOnce(page([
      { _: 'message', id: 5, date: 100, grouped_id: 'album', media: { photo: { id: 50 } } },
      { _: 'messageEmpty', id: 4 },
    ]))
    .mockResolvedValueOnce(page([{ _: 'messageEmpty', id: 3 }]))
    .mockResolvedValueOnce(page([
      { _: 'messageEmpty', id: 2 },
      { _: 'message', id: 1, date: 100, grouped_id: 'album', message: 'Album caption', media: { photo: { id: 10 } } },
      { _: 'message', id: 0, date: 0 },
    ]))

  const messages = await collectMessages(withText)
  expect(messages.map(message => ({ id: message.messageId, text: message.sourceText })))
    .toEqual([
      { id: 5, text: withText ? 'Album caption' : undefined },
      { id: 1, text: withText ? 'Album caption' : undefined },
    ])
})

it.each([
  { _: 'message', id: 1, media: { photo: { id: 10 } } },
  { _: 'messageEmpty', id: '1' },
])('rejects malformed history instead of treating it as an empty message: %p', async message => {
  jest.spyOn(globalThis, 'fetch').mockResolvedValueOnce(page([message]))

  await expect(collectMessages()).rejects.toBeInstanceOf(ZodError)
})
