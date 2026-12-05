jest.mock('amqplib')
jest.mock('../constants', () => ({
  AMQP_IMAGE_FILE_CHANNEL: 'image_files',
  ELASTIC_INDEX: 'image_text',
  telegramChat: { memes: 'suggestions' },
}))
jest.mock('fs/promises', () => ({ access: jest.fn() }))
jest.mock('../utils', () => ({
  getElasticClient: jest.fn(),
  InfoMessage: class InfoMessage extends Error {},
}))
jest.mock('../services/utils', () => ({
  ...jest.requireActual('../services/utils/parseQueueMessage'),
  getAmqpQueue: jest.fn(),
}))
jest.mock('../services/ocr/utils', () => ({
  recogniseText: jest.fn(),
  blackListChecker: jest.fn().mockResolvedValue(true),
  getNewDoc: jest.fn().mockReturnValue({ channelName: 'test' }),
  handlePublisherDistribution: jest.fn(),
}))

import fs from 'fs/promises'
import amqplib from 'amqplib'
import type { Logger } from 'winston'
import { getElasticClient } from '../utils'
import { getAmqpQueue } from '../services/utils'
import { recogniseText } from '../services/ocr/utils'
import { ocr } from '../services/ocr'

const imageData = { channelName: 'test', messageId: 1, photoId: 100, date: 1700000000 }
const missingPayload = { ...imageData, fileName: '/missing.jpg' }
const availablePayload = { ...imageData, messageId: 2, fileName: '/available.jpg' }
const missing = { content: Buffer.from(JSON.stringify(missingPayload)) }
const available = { content: Buffer.from(JSON.stringify(availablePayload)) }
const stopped = new Error('End of test queue')
const channel = { get: jest.fn(), ack: jest.fn(), nack: jest.fn(), close: jest.fn() }
const connection = { close: jest.fn() }
const elastic = { index: jest.fn().mockResolvedValue({ _id: 'indexed' }), close: jest.fn() }
const clearTimeout = jest.fn()
const logger = { warn: jest.fn() } as unknown as Logger

beforeEach(() => {
  jest.clearAllMocks()
  jest.mocked(fs.access).mockReset().mockResolvedValue(undefined)
  jest.mocked(amqplib.connect).mockResolvedValue(connection as unknown as amqplib.Connection)
  jest.mocked(getElasticClient).mockResolvedValue(elastic as never)
  jest.mocked(getAmqpQueue).mockResolvedValue([channel as never, jest.fn(), clearTimeout])
  jest.mocked(recogniseText).mockReset().mockResolvedValue({ eng: 'Recognized text' })
  channel.get
    .mockReset()
    .mockResolvedValueOnce(missing)
    .mockResolvedValueOnce(available)
    .mockRejectedValue(stopped)
})

test('acknowledges a missing image and indexes the next queued image', async () => {
  jest.mocked(fs.access).mockRejectedValueOnce(
    Object.assign(new Error('Missing file'), {
      code: 'ENOENT',
    }),
  )

  await expect(ocr(logger)).rejects.toBe(stopped)

  expect(channel.ack.mock.calls).toEqual([[missing], [available]])
  expect(recogniseText).toHaveBeenCalledTimes(1)
  expect(recogniseText).toHaveBeenCalledWith(availablePayload, logger)
  expect(elastic.index).toHaveBeenCalledTimes(1)
  expect(logger.warn).toHaveBeenCalledWith(expect.stringContaining('/missing.jpg'))
  expect(channel.close).toHaveBeenCalledTimes(1)
  expect(connection.close).toHaveBeenCalledTimes(1)
  expect(elastic.close).toHaveBeenCalledTimes(1)
})

test('leaves the message queued when checking the image fails with a permission error', async () => {
  const denied = Object.assign(new Error('Permission denied'), { code: 'EACCES' })
  jest.mocked(fs.access).mockRejectedValueOnce(denied)

  await expect(ocr(logger)).rejects.toBe(denied)

  expect(channel.ack).not.toHaveBeenCalled()
  expect(recogniseText).not.toHaveBeenCalled()
})

test('leaves the message queued when OCR has a transient failure', async () => {
  const unavailable = new Error('OCR service unavailable')
  jest.mocked(recogniseText).mockRejectedValueOnce(unavailable)

  await expect(ocr(logger)).rejects.toBe(unavailable)

  expect(channel.ack).not.toHaveBeenCalled()
})

test('drops malformed queued input without requeueing and still indexes the next valid image', async () => {
  const malformed = { content: Buffer.from(JSON.stringify({ fileName: '/malformed.jpg' })) }
  channel.get
    .mockReset()
    .mockResolvedValueOnce(malformed)
    .mockResolvedValueOnce(available)
    .mockRejectedValue(stopped)

  await expect(ocr(logger)).rejects.toBe(stopped)

  expect(channel.nack).toHaveBeenCalledWith(malformed, false, false)
  expect(channel.ack.mock.calls).toEqual([[available]])
  expect(fs.access).toHaveBeenCalledTimes(1)
  expect(fs.access).toHaveBeenCalledWith('/available.jpg')
  expect(recogniseText).toHaveBeenCalledWith(availablePayload, logger)
  expect(elastic.index).toHaveBeenCalledTimes(1)
})
