import type { Message } from 'amqplib'
import { imageDataMessageSchema, nlpMessageSchema } from '../schemas/backendQueues'
import { parseQueueMessage } from '../services/utils/parseQueueMessage'

const message = (body: string): Message => ({
  content: Buffer.from(body),
  fields: { deliveryTag: 1, redelivered: false, exchange: '', routingKey: 'images' },
  properties: {
    contentType: undefined,
    contentEncoding: undefined,
    headers: {},
    deliveryMode: undefined,
    priority: undefined,
    correlationId: undefined,
    replyTo: undefined,
    expiration: undefined,
    messageId: undefined,
    timestamp: undefined,
    type: undefined,
    userId: undefined,
    appId: undefined,
    clusterId: undefined,
  },
})

it.each([
  '{',
  'null',
  JSON.stringify({ channelName: 'channel', messageId: '1', photoId: 2, date: 100 }),
  JSON.stringify({ channelName: 'channel', messageId: 1, date: 100 }),
])('rejects poison messages without requeueing them', body => {
  const channel = { nack: jest.fn() }
  const logger = { warn: jest.fn() }
  const queued = message(body)
  expect(parseQueueMessage(imageDataMessageSchema, queued, channel, logger)).toBeUndefined()
  expect(channel.nack).toHaveBeenCalledTimes(1)
  expect(channel.nack).toHaveBeenCalledWith(queued, false, false)
  expect(logger.warn).toHaveBeenCalledTimes(1)
})

it('retains valid image work and its caption after rejecting a preceding poison message', () => {
  const channel = { nack: jest.fn() }
  const logger = { warn: jest.fn() }
  parseQueueMessage(imageDataMessageSchema, message('{}'), channel, logger)
  const payload = {
    channelName: 'channel',
    messageId: 1,
    photoId: 2,
    date: 100,
    sourceText: 'Album caption\nSecond line',
  }
  const queued = message(JSON.stringify(payload))
  expect(parseQueueMessage(imageDataMessageSchema, queued, channel, logger)).toEqual(payload)
  expect(channel.nack).toHaveBeenCalledTimes(1)
  expect(channel.nack).not.toHaveBeenCalledWith(queued, expect.anything(), expect.anything())
})

it('rejects malformed nested publisher data before it can select subscribers', () => {
  const channel = { nack: jest.fn() }
  const queued = message(JSON.stringify({
    memeId: 'meme',
    memeData: { timestamp: 100, fileName: 'photo.jpg', channelName: 'channel', messageId: 1, date: 100, eng: [] },
    matchedKeywords: ['keyword'],
  }))
  expect(parseQueueMessage(nlpMessageSchema, queued, channel, { warn: jest.fn() })).toBeUndefined()
  expect(channel.nack).toHaveBeenCalledWith(queued, false, false)
})
