import { z } from 'zod'
import { parseJsonResponse } from '../schemas/json'
import {
  channelListSchema,
  channelSuggestionListSchema,
  featuredChannelListSchema,
  featuredChannelResponseSchema,
  latestMemesSchema,
  memeSchema,
  searchPreferencesSchema,
} from '../schemas/web'
import { getMemeResponseEntity } from '../services/servers/utils/getMemeResponseEntity'

const meme = getMemeResponseEntity('meme-id', {
  channelName: 'channel',
  messageId: 42,
  fileName: 'data/media/meme.jpg',
  eng: 'recognized text',
})

it('rejects a whole meme page when a nested meme is malformed', async () => {
  const response = new Response(JSON.stringify({
    result: [meme, { ...meme, text: { eng: null } }],
    total: 2,
    totalPages: 1,
  }))

  await expect(parseJsonResponse(latestMemesSchema, response)).rejects.toThrow(z.ZodError)
})

it('requires numeric Telegram message IDs without coercing invalid API responses', async () => {
  await expect(parseJsonResponse(
    memeSchema,
    new Response(JSON.stringify({ ...meme, messageId: '42' })),
  )).rejects.toThrow(z.ZodError)

  const parsed = await parseJsonResponse(memeSchema, new Response(JSON.stringify(meme)))
  expect(new URL(`${parsed.channel}/${parsed.messageId}`, 'https://t.me/').pathname)
    .toBe('/channel/42')
})

it('allows available channels with null status but rejects unknown statuses', async () => {
  const response = new Response(JSON.stringify({
    result: [{ name: 'channel', status: null }],
    totalPages: 1,
  }))
  const parsed = await parseJsonResponse(channelListSchema, response)
  expect(parsed.result[0].status).toBeNull()

  await expect(parseJsonResponse(channelListSchema, new Response(JSON.stringify({
    result: [{ name: 'channel', status: 'AVAILABLE' }],
    totalPages: 1,
  })))).rejects.toThrow(z.ZodError)
})

it('accepts name-only suggestions without weakening the channel response contract', async () => {
  const body = JSON.stringify({ result: [{ name: 'channel' }], totalPages: 1 })
  await expect(parseJsonResponse(channelSuggestionListSchema, new Response(body)))
    .resolves.toEqual({ result: [{ name: 'channel' }], totalPages: 1 })
  await expect(parseJsonResponse(channelListSchema, new Response(body))).rejects.toThrow(z.ZodError)
})

it('accepts the public featured summary while requiring details for the admin dialog', async () => {
  const summary = { username: 'channel', title: 'Channel' }
  await expect(parseJsonResponse(featuredChannelListSchema, new Response(JSON.stringify({
    result: [summary],
  })))).resolves.toEqual({ result: [summary] })

  const [details] = await parseJsonResponse(featuredChannelResponseSchema, new Response(
    JSON.stringify([{ ...summary, timestamp: 1_700_000_000, comment: null }]),
  ))
  expect(new Date(details.timestamp * 1000).getUTCFullYear()).toBe(2023)
  expect(details.comment).toBeNull()
  await expect(parseJsonResponse(
    featuredChannelResponseSchema,
    new Response(JSON.stringify([summary])),
  )).rejects.toThrow(z.ZodError)
  await expect(parseJsonResponse(featuredChannelResponseSchema, new Response('[]')))
    .rejects.toThrow(z.ZodError)
})

it.each([{}, { englishOnly: 'false' }, { englishOnly: 0 }, null])(
  'rejects malformed server preferences rather than treating them as checkbox values: %p',
  async value => {
    await expect(parseJsonResponse(
      searchPreferencesSchema,
      new Response(JSON.stringify(value)),
    )).rejects.toThrow(z.ZodError)
  },
)

it('preserves an explicit false checkbox preference', async () => {
  const preference = await parseJsonResponse(
    searchPreferencesSchema,
    new Response('{"englishOnly":false}'),
  )
  expect(preference.englishOnly).toBe(false)
})
