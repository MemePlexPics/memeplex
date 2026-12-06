jest.mock('axios')
jest.mock('../constants', () => ({ OCR_SPACE_PRO_API_USA: 'https://ocr.example' }))
jest.mock('../utils', () => ({
  InfoMessage: class InfoMessage extends Error {},
  insertProxyToRequest: jest.fn(),
}))
jest.mock('../utils/mysql-queries', () => ({ updateProxyAvailability: jest.fn() }))
jest.mock('../services/ocr/utils', () => ({
  ocrSpace: jest.requireActual('../services/ocr/utils/ocrSpace').ocrSpace,
  chooseRandomOCRSpaceKey: jest.fn().mockResolvedValue({ key: 'test-key', isPro: false }),
  handleProKeyError: jest.fn(),
}))

import axios from 'axios'
import { ZodError } from 'zod'
import { recogniseTextOcrSpace } from '../services/ocr/utils/recogniseTextOcrSpace'

beforeEach(() => {
  jest.spyOn(console, 'log').mockImplementation(() => {})
})

afterEach(() => jest.restoreAllMocks())

it('extracts text from a successful OCR response with a nullable error field', async () => {
  jest.mocked(axios).mockResolvedValue({ data: {
    IsErroredOnProcessing: false,
    ErrorMessage: null,
    ParsedResults: [{ ParsedText: 'First\r\nline' }, { ParsedText: 'Second page' }],
  } })

  await expect(recogniseTextOcrSpace('https://images.example/meme.jpg', 'eng'))
    .resolves.toBe('First line Second page')
})

it.each<[unknown, string]>([
  [null, ''],
  [undefined, ''],
  ['Processing failed', 'Processing failed'],
  [['First error', 'Second error'], 'First error,Second error'],
])('does not publish text when OCR reports an error: %p', async (errorMessage, message) => {
  jest.mocked(axios).mockResolvedValue({ data: {
    IsErroredOnProcessing: true,
    ErrorMessage: errorMessage,
    ParsedResults: [{ ParsedText: 'Partial text' }],
  } })

  await expect(recogniseTextOcrSpace('https://images.example/meme.jpg', 'eng'))
    .rejects.toEqual(new Error(message))
})

it('rejects malformed OCR text before it reaches normalization', async () => {
  jest.mocked(axios).mockResolvedValue({ data: {
    IsErroredOnProcessing: false,
    ErrorMessage: null,
    ParsedResults: [{ ParsedText: 42 }],
  } })

  await expect(recogniseTextOcrSpace('https://images.example/meme.jpg', 'eng'))
    .rejects.toBeInstanceOf(ZodError)
})
