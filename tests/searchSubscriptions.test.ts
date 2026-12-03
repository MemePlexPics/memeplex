jest.mock('../constants', () => ({
  MAX_FREE_USER_CHANNEL_SUBS: 1000,
  MAX_SEARCH_QUERY_LENGTH: 200,
  TG_INLINE_BOT_PAGE_SIZE: 10,
  telegramChat: { premoderation: -100 },
}))
jest.mock('../constants/publisher', () => ({ QUERY_REDUNDANT_WORDS: [] }))
jest.mock('../services/servers/tg-bots/pics/handlers', () => ({
  onBotRecieveText: jest.fn(),
}))
jest.mock('../services/servers/tg-bots/pics/utils', () => ({}))
jest.mock('../services/servers/tg-bots/pics/states', () => ({}))
jest.mock('../utils', () => ({
  getDbConnection: jest.fn(async () => ({ close: jest.fn() })),
}))
jest.mock('../utils/mysql-queries', () => ({
  insertBotInlineAction: jest.fn(),
  upsertBotInlineUser: jest.fn(),
}))
jest.mock('../services/servers/utils', () => ({
  searchMemes: jest.fn(async () => ({ result: [], totalPages: 0 })),
}))
jest.mock('../services/servers/tg-bots/pics/utils/requireSearchSubscriptions', () => {
  const actual = jest.requireActual(
    '../services/servers/tg-bots/pics/utils/requireSearchSubscriptions',
  )
  return { ...actual, requireSearchSubscriptions: actual.createSearchSubscriptionGate('channel1') }
})

import type {
  ChatMember,
  Update,
  Message,
  CallbackQuery,
} from 'telegraf/typings/core/types/typegram'
import type { TTelegrafContext } from '../services/servers/tg-bots/pics/types'
import { ECallback, EState } from '../services/servers/tg-bots/pics/constants'
import { createSearchSubscriptionGate } from '../services/servers/tg-bots/pics/utils/requireSearchSubscriptions'
import { handleMemeSearchRequest } from '../services/servers/tg-bots/pics/handlers/handleMemeSearchRequest'
import { handleCallbackQuery } from '../services/servers/tg-bots/pics/utils/handleCallbackQuery'
import { onInlineQuery } from '../services/servers/tg-bots/pics/handlers/onInlineQuery'
import { onBotRecieveText } from '../services/servers/tg-bots/pics/handlers'

const month = 30 * 24 * 60 * 60 * 1000
const member = (status: string, is_member?: boolean) => ({ status, is_member }) as ChatMember
const context = () => {
  const getChatMember = jest.fn(async (_channel: string, userId: number) =>
    member(userId === 99 ? 'administrator' : 'left'),
  )
  const reply = jest.fn()
  const ctx = {
    from: { id: 1, first_name: 'User', language_code: 'en' },
    botInfo: { id: 99 },
    telegram: { getChatMember },
    hasPremiumSubscription: Promise.resolve(false),
    session: { state: EState.MAIN, search: { query: null, nextPage: null }, latest: {} },
    sessionInMemory: {},
    update: { message: { text: 'cat', message_id: 1 } },
    reply,
    answerInlineQuery: jest.fn(),
  } as unknown as TTelegrafContext
  return { ctx, reply, getChatMember }
}

beforeEach(() => jest.clearAllMocks())
afterEach(() => jest.useRealTimers())

it.each([undefined, '', '  , , ', 'https://example.com/channel1,@bad-name'])(
  'allows searches without valid required channels: %s',
  async config => {
    const { ctx, getChatMember } = context()
    const gate = createSearchSubscriptionGate(config)
    await expect(gate(ctx)).resolves.toBe(true)
    await expect(gate(ctx)).resolves.toBe(true)
    expect(getChatMember).not.toHaveBeenCalled()
    expect(ctx.session.usedSearchSubscriptionTrial).toBeUndefined()
  },
)

it('normalizes and deduplicates channel forms and translates only confirmed missing channels', async () => {
  const { ctx, reply, getChatMember } = context()
  ctx.session.usedSearchSubscriptionTrial = true
  const gate = createSearchSubscriptionGate(
    ' Channel1, @CHANNEL2, https://t.me/channel3/, @channel1 ',
  )
  await expect(gate(ctx)).resolves.toBe(false)
  expect(reply).toHaveBeenLastCalledWith(
    'Subscribe to these channels to use this bot: @channel1, @channel2, @channel3',
  )
  expect(getChatMember).toHaveBeenCalledTimes(6)
  ctx.from.language_code = 'ru'
  await expect(gate(ctx)).resolves.toBe(false)
  expect(reply).toHaveBeenLastCalledWith(
    'Чтобы использовать бота, подпишитесь на каналы: @channel1, @channel2, @channel3',
  )
})

it('allows the first otherwise-refused search and persists its use in the session', async () => {
  const { ctx, reply } = context()
  const gate = createSearchSubscriptionGate('channel1')
  await expect(gate(ctx)).resolves.toBe(true)
  expect(reply).not.toHaveBeenCalled()
  const next = context().ctx
  next.session = JSON.parse(JSON.stringify(ctx.session))
  await expect(createSearchSubscriptionGate('channel1')(next)).resolves.toBe(false)
})

it('does not consume the free search for premium users or a failed premium lookup', async () => {
  const { ctx, getChatMember } = context()
  const gate = createSearchSubscriptionGate('channel1')
  ctx.hasPremiumSubscription = Promise.resolve(true)
  await expect(gate(ctx)).resolves.toBe(true)
  Object.defineProperty(ctx, 'hasPremiumSubscription', {
    get: () => Promise.reject(new Error('DB unavailable')),
    configurable: true,
  })
  await expect(gate(ctx)).resolves.toBe(true)
  expect(getChatMember).not.toHaveBeenCalled()
  expect(ctx.session.usedSearchSubscriptionTrial).toBeUndefined()
  Object.defineProperty(ctx, 'hasPremiumSubscription', { value: Promise.resolve(false) })
  await expect(gate(ctx)).resolves.toBe(true)
  await expect(gate(ctx)).resolves.toBe(false)
})

it.each(['member', 'left', 'kicked', 'restricted', 'unknown'])(
  'allows search when the bot is not an admin (%s)',
  async status => {
    const { ctx, getChatMember } = context()
    ctx.session.usedSearchSubscriptionTrial = true
    getChatMember.mockResolvedValue(member(status))
    await expect(createSearchSubscriptionGate('channel1')(ctx)).resolves.toBe(true)
    expect(getChatMember).toHaveBeenCalledTimes(1)
    expect(getChatMember).toHaveBeenCalledWith('@channel1', 99)
  },
)

it.each([99, 1])(
  'fails open when membership lookup fails for ID %s and retries later',
  async failedId => {
    const { ctx, getChatMember } = context()
    const gate = createSearchSubscriptionGate('channel1')
    getChatMember.mockImplementation(async (_channel, userId) => {
      if (userId === failedId) throw new Error('Telegram unavailable or insufficient permissions')
      return member('administrator')
    })
    await expect(gate(ctx)).resolves.toBe(true)
    expect(ctx.session.usedSearchSubscriptionTrial).toBeUndefined()
    getChatMember.mockImplementation(async (_channel, userId) =>
      member(userId === 99 ? 'administrator' : 'left'),
    )
    await expect(gate(ctx)).resolves.toBe(true)
    await expect(gate(ctx)).resolves.toBe(false)
  },
)

it.each([
  ['left', undefined, false],
  ['kicked', undefined, false],
  ['restricted', false, false],
  ['member', undefined, true],
  ['administrator', undefined, true],
  ['creator', undefined, true],
  ['restricted', true, true],
  ['restricted', undefined, true],
  ['unknown', undefined, true],
] as const)('handles subscriber status %s / %s', async (status, isMember, allowed) => {
  const { ctx, getChatMember } = context()
  ctx.session.usedSearchSubscriptionTrial = true
  getChatMember.mockImplementation(async (_channel, userId) =>
    userId === 99 ? member('creator') : member(status, isMember),
  )
  await expect(createSearchSubscriptionGate('channel1')(ctx)).resolves.toBe(allowed)
})

it('requires only channels with successful negative checks despite failures in other channels', async () => {
  const { ctx, reply, getChatMember } = context()
  ctx.session.usedSearchSubscriptionTrial = true
  getChatMember.mockImplementation(async (channel, userId) => {
    if (channel === '@channel1') throw new Error('not accessible')
    if (channel === '@channel2') return member('member')
    return member(userId === 99 ? 'administrator' : 'left')
  })
  await expect(createSearchSubscriptionGate('channel1,channel2,channel3')(ctx)).resolves.toBe(false)
  expect(reply).toHaveBeenCalledWith('Subscribe to these channels to use this bot: @channel3')
})

it('unlocks immediately after subscribing and caches positive checks for exactly 30 days', async () => {
  jest.useFakeTimers().setSystemTime(new Date('2026-01-01'))
  const { ctx, getChatMember } = context()
  const gate = createSearchSubscriptionGate('channel1')
  ctx.session.usedSearchSubscriptionTrial = true
  await expect(gate(ctx)).resolves.toBe(false)
  getChatMember.mockResolvedValue(member('administrator'))
  await expect(gate(ctx)).resolves.toBe(true)
  getChatMember.mockClear().mockRejectedValue(new Error('not available'))
  jest.advanceTimersByTime(month - 1)
  await expect(gate(ctx)).resolves.toBe(true)
  expect(getChatMember).not.toHaveBeenCalled()
  jest.advanceTimersByTime(1)
  await expect(gate(ctx)).resolves.toBe(true)
  expect(getChatMember).toHaveBeenCalledTimes(1)
  getChatMember.mockImplementation(async (_channel, userId) =>
    member(userId === 99 ? 'administrator' : 'left'),
  )
  await expect(gate(ctx)).resolves.toBe(false)
})

it('isolates cached subscriptions by user and bot and does not consume the trial for subscribers', async () => {
  const { ctx, getChatMember } = context()
  const gate = createSearchSubscriptionGate('channel1')
  getChatMember.mockResolvedValue(member('administrator'))
  await expect(gate(ctx)).resolves.toBe(true)
  expect(ctx.session.usedSearchSubscriptionTrial).toBeUndefined()
  ctx.session.usedSearchSubscriptionTrial = true
  ctx.from.id = 2
  getChatMember.mockImplementation(async (_channel, userId) =>
    member(userId === ctx.botInfo.id ? 'administrator' : 'left'),
  )
  await expect(gate(ctx)).resolves.toBe(false)
  ctx.from.id = 1
  ctx.botInfo.id = 100
  await expect(gate(ctx)).resolves.toBe(false)
})

it('allows inline searches before and after refusal without spending the in-bot trial', async () => {
  const { ctx, getChatMember } = context()
  const inlineQuery = { id: 'inline', from: ctx.from, query: 'cat', offset: '' }
  Object.defineProperty(ctx, 'inlineQuery', { value: inlineQuery, configurable: true })
  await expect(createSearchSubscriptionGate('channel1')(ctx)).resolves.toBe(true)
  await onInlineQuery(ctx as TTelegrafContext<Update.InlineQueryUpdate>, 1)
  expect(ctx.answerInlineQuery).toHaveBeenCalled()
  expect(ctx.session.usedSearchSubscriptionTrial).toBeUndefined()
  expect(getChatMember).not.toHaveBeenCalled()
  Object.defineProperty(ctx, 'inlineQuery', { value: undefined })
  const messageCtx = ctx as TTelegrafContext<Update.MessageUpdate<Message.TextMessage>>
  await handleMemeSearchRequest(messageCtx)
  expect(onBotRecieveText).toHaveBeenCalledTimes(1)
  await handleMemeSearchRequest(messageCtx)
  expect(onBotRecieveText).toHaveBeenCalledTimes(1)
  expect(ctx.reply).toHaveBeenLastCalledWith(
    'Subscribe to these channels to use this bot: @channel1',
  )
  Object.defineProperty(ctx, 'inlineQuery', { value: inlineQuery })
  await onInlineQuery(ctx as TTelegrafContext<Update.InlineQueryUpdate>, 2)
  expect(ctx.answerInlineQuery).toHaveBeenCalledTimes(2)
})

it('blocks in-bot pagination after the trial without changing search state, then unlocks after joining', async () => {
  const { ctx, getChatMember } = context()
  ctx.session.usedSearchSubscriptionTrial = true
  ctx.session.search = { query: 'cat', nextPage: 2 }
  const callbackCtx = {
    ...ctx,
    update: {
      update_id: 1,
      callback_query: {
        id: 'next',
        from: ctx.from,
        chat_instance: 'chat',
        data: ECallback.SEARCH_NEXT_PAGE,
      },
    },
  } as TTelegrafContext<Update.CallbackQueryUpdate<CallbackQuery>>
  await handleCallbackQuery(callbackCtx)
  expect(onBotRecieveText).not.toHaveBeenCalled()
  expect(ctx.session.search).toEqual({ query: 'cat', nextPage: 2 })
  getChatMember.mockResolvedValue(member('administrator'))
  await handleCallbackQuery(callbackCtx)
  expect(onBotRecieveText).toHaveBeenCalledWith(callbackCtx, 'cat')
})

it('passes at exactly three seconds without caching the pass or spending the trial', async () => {
  jest.useFakeTimers()
  const { ctx, reply, getChatMember } = context()
  const pending = Promise.withResolvers<ChatMember>()
  getChatMember.mockReturnValueOnce(pending.promise)
  const gate = createSearchSubscriptionGate('channel1')
  const settled = jest.fn()
  const result = gate(ctx).then(settled)
  await jest.advanceTimersByTimeAsync(2_999)
  expect(settled).not.toHaveBeenCalled()
  await jest.advanceTimersByTimeAsync(1)
  await result
  expect(settled).toHaveBeenCalledWith(true)
  expect(ctx.session.usedSearchSubscriptionTrial).toBeUndefined()
  expect(reply).not.toHaveBeenCalled()

  await expect(gate(ctx)).resolves.toBe(true)
  await expect(gate(ctx)).resolves.toBe(false)
  expect(reply).toHaveBeenCalledTimes(1)
  pending.resolve(member('administrator'))
  await jest.advanceTimersByTimeAsync(0)
  expect(reply).toHaveBeenCalledTimes(1)
})

it.each([99, 1])(
  'continues the request after a timeout waiting for ID %s and caches a late subscription',
  async pendingId => {
    jest.useFakeTimers()
    const { ctx, getChatMember } = context()
    const pending = Promise.withResolvers<ChatMember>()
    getChatMember.mockImplementation(async (_channel, userId) =>
      userId === pendingId ? pending.promise : member('administrator'),
    )
    const gate = createSearchSubscriptionGate('channel1')
    const result = gate(ctx)
    await jest.advanceTimersByTimeAsync(3_000)
    await expect(result).resolves.toBe(true)
    pending.resolve(member('administrator'))
    await jest.advanceTimersByTimeAsync(0)
    expect(getChatMember).toHaveBeenCalledWith('@channel1', ctx.from.id)
    getChatMember.mockClear().mockRejectedValue(new Error('unavailable'))
    await expect(gate(ctx)).resolves.toBe(true)
    expect(getChatMember).not.toHaveBeenCalled()
    expect(ctx.session.usedSearchSubscriptionTrial).toBeUndefined()

    getChatMember.mockImplementation(async (_channel, userId) =>
      member(userId === 99 ? 'administrator' : 'left'),
    )
    await jest.advanceTimersByTimeAsync(month)
    await expect(gate(ctx)).resolves.toBe(true)
    await expect(gate(ctx)).resolves.toBe(false)
  },
)

it.each(['left', 'error'])(
  'does not send a delayed refusal or spend the trial after a late %s result',
  async outcome => {
    jest.useFakeTimers()
    const { ctx, reply, getChatMember } = context()
    const pending = Promise.withResolvers<ChatMember>()
    getChatMember
      .mockResolvedValueOnce(member('administrator'))
      .mockReturnValueOnce(pending.promise)
    const gate = createSearchSubscriptionGate('channel1')
    const result = gate(ctx)
    await jest.advanceTimersByTimeAsync(3_000)
    await expect(result).resolves.toBe(true)
    if (outcome === 'error') pending.reject(new Error('late failure'))
    else pending.resolve(member(outcome))
    await jest.advanceTimersByTimeAsync(0)
    expect(reply).not.toHaveBeenCalled()
    expect(ctx.session.usedSearchSubscriptionTrial).toBeUndefined()
    await expect(gate(ctx)).resolves.toBe(true)
    await expect(gate(ctx)).resolves.toBe(false)
  },
)

it('uses one deadline across channels and continues checking the remaining channels afterwards', async () => {
  jest.useFakeTimers()
  const { ctx, reply, getChatMember } = context()
  ctx.session.usedSearchSubscriptionTrial = true
  const pending = Promise.withResolvers<ChatMember>()
  const firstChannel = Promise.withResolvers<ChatMember>()
  getChatMember.mockImplementation(async (channel, userId) => {
    if (userId === 99) return member('administrator')
    if (channel === '@channel1') {
      return firstChannel.promise
    }
    if (channel === '@channel2') return pending.promise
    return member('member')
  })
  const gate = createSearchSubscriptionGate('channel1,channel2,channel3')
  const result = gate(ctx)
  await jest.advanceTimersByTimeAsync(2_000)
  firstChannel.resolve(member('left'))
  await jest.advanceTimersByTimeAsync(1_000)
  await expect(result).resolves.toBe(true)
  expect(reply).not.toHaveBeenCalled()
  pending.resolve(member('member'))
  await jest.advanceTimersByTimeAsync(0)
  getChatMember.mockClear().mockImplementation(async (channel, userId) => {
    if (channel !== '@channel1') throw new Error('unavailable')
    return member(userId === 99 ? 'administrator' : 'left')
  })
  await expect(gate(ctx)).resolves.toBe(false)
  expect(reply).toHaveBeenCalledWith('Subscribe to these channels to use this bot: @channel1')
  expect(getChatMember).toHaveBeenCalledTimes(2)
})

it('includes premium lookup in the deadline and still processes later membership results', async () => {
  jest.useFakeTimers()
  const { ctx, getChatMember } = context()
  const premium = Promise.withResolvers<boolean>()
  ctx.hasPremiumSubscription = premium.promise
  getChatMember.mockResolvedValue(member('administrator'))
  const gate = createSearchSubscriptionGate('channel1')
  const result = gate(ctx)
  await jest.advanceTimersByTimeAsync(3_000)
  await expect(result).resolves.toBe(true)
  expect(getChatMember).not.toHaveBeenCalled()
  premium.resolve(false)
  await jest.advanceTimersByTimeAsync(0)
  getChatMember.mockClear().mockRejectedValue(new Error('unavailable'))
  await expect(gate(ctx)).resolves.toBe(true)
  expect(getChatMember).not.toHaveBeenCalled()
})

it('lets the message handler search after the deadline without a delayed refusal', async () => {
  jest.useFakeTimers()
  const { ctx, reply, getChatMember } = context()
  ctx.from.id = 42
  ctx.session.usedSearchSubscriptionTrial = true
  const pending = Promise.withResolvers<ChatMember>()
  getChatMember.mockReturnValueOnce(pending.promise)
  const result = handleMemeSearchRequest(
    ctx as TTelegrafContext<Update.MessageUpdate<Message.TextMessage>>,
  )
  await jest.advanceTimersByTimeAsync(3_000)
  await result
  expect(onBotRecieveText).toHaveBeenCalledWith(ctx, 'cat')
  pending.resolve(member('administrator'))
  await jest.advanceTimersByTimeAsync(0)
  expect(reply).not.toHaveBeenCalled()
  expect(onBotRecieveText).toHaveBeenCalledTimes(1)
})
