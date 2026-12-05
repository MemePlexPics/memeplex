import express from 'express'
import { once } from 'events'
import type { Server } from 'http'
import type { AddressInfo } from 'net'
import { promisify } from 'util'
import { createWebActionLogger } from '../services/servers/web/logWebAction'

const write = jest.fn(async () => {})
const onError = jest.fn()
let server: Server
let baseUrl: string

beforeAll(async () => {
  const app = express()
  const logAction = createWebActionLogger(write, onError)
  app.get('/search', logAction('search'), (_req, res) => res.json({ result: [{ id: 'meme' }] }))
  server = app.listen(0, '127.0.0.1')
  await once(server, 'listening')
  baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
})

afterAll(async () => {
  await promisify(server.close.bind(server))()
})

beforeEach(() => {
  jest.clearAllMocks()
})

it('records search context and country without retaining visitor identifiers', async () => {
  const response = await fetch(`${baseUrl}/search?query=cat&page=2&ip=192.0.2.1`, {
    headers: {
      'CF-IPCountry': 'ua',
      'CF-Connecting-IP': '192.0.2.1',
      'X-Forwarded-For': '192.0.2.1',
      'User-Agent': 'identifying browser',
      Cookie: 'session=identifying-cookie',
    },
  })
  expect(await response.json()).toEqual({ result: [{ id: 'meme' }] })
  expect(write).toHaveBeenCalledTimes(1)
  expect(write).toHaveBeenCalledWith({
    action: 'search',
    query: 'cat',
    page: '2',
    memeId: null,
    country: 'UA',
    status: 200,
  })
})

it.each([undefined, 'XX', 'T1', '192.0.2.1'])(
  'does not persist an unknown or malformed country (%s)',
  async country => {
    const response = await fetch(`${baseUrl}/search?query=cat`, {
      headers: country ? { 'CF-IPCountry': country } : {},
    })
    await response.arrayBuffer()
    expect(write).toHaveBeenCalledWith(expect.objectContaining({ country: null }))
  },
)

it('returns search results without waiting for analytics and handles a later write failure', async () => {
  let rejectWrite!: (error: Error) => void
  write.mockReturnValueOnce(
    new Promise<void>((_resolve, reject) => {
      rejectWrite = reject
    }),
  )
  const reported = new Promise<void>(resolve => onError.mockImplementationOnce(resolve))

  const response = await fetch(`${baseUrl}/search?query=cat`)
  expect(response.status).toBe(200)
  expect(await response.json()).toEqual({ result: [{ id: 'meme' }] })
  rejectWrite(new Error('Database unavailable'))
  await reported
  expect(onError).toHaveBeenCalledTimes(1)
})
