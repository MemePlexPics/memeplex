jest.mock('../utils', () => ({
  getDbConnection: jest.fn(async () => ({ close: jest.fn() })),
}))
jest.mock('../utils/mysql-queries', () => ({
  insertChannel: jest.fn(),
  selectChannel: jest.fn(),
  updateChannelAvailability: jest.fn(),
  proceedChannelSuggestion: jest.fn(),
  updateBlackList: jest.fn(),
  removeFeaturedChannel: jest.fn(),
  selectFeaturedChannelByUsername: jest.fn(async () => []),
  upsertFeaturedChannel: jest.fn(async () => 1),
  selectBotUserByUsername: jest.fn(async () => []),
  updateTelegrafSessionPremiumUntil: jest.fn(),
  upsertBotPremiumUser: jest.fn(),
  deleteBotPremiumUser: jest.fn(),
}))
jest.mock('../services/servers/utils', () => ({
  setMemeState: jest.fn(),
  setChannelMemesState: jest.fn(),
}))
jest.mock('../constants', () => ({ OCR_LANGUAGES: ['eng', 'rus'], TG_API_PARSE_FROM_DATE: 0 }))
jest.mock('winston', () => ({
  createLogger: () => ({ info: jest.fn() }),
  format: { combine: jest.fn(), timestamp: jest.fn(), json: jest.fn() },
  transports: { File: jest.fn() },
}))

import express from 'express'
import { once } from 'node:events'
import type { Server } from 'node:http'
import { promisify } from 'node:util'
import { adminRouter } from '../services/servers/web/routers/admin'
import { getDbConnection } from '../utils'
import { insertChannel, upsertFeaturedChannel } from '../utils/mysql-queries'
import { setMemeState, setChannelMemesState } from '../services/servers/utils'

const originalAdminPassword = process.env.MEMEPLEX_ADMIN_PASSWORD
const originalModeratorPassword = process.env.MEMEPLEX_MODERATOR_PASSWORD
let server: Server
let baseUrl: string

beforeAll(async () => {
  const app = express()
  app.use(express.json())
  app.use('/admin', adminRouter)
  server = app.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const address = server.address()
  if (!address || typeof address === 'string') throw new Error('Expected TCP test listener')
  baseUrl = `http://127.0.0.1:${address.port}/admin`
})

beforeEach(() => {
  jest.clearAllMocks()
  process.env.MEMEPLEX_ADMIN_PASSWORD = 'admin-test-password'
  process.env.MEMEPLEX_MODERATOR_PASSWORD = 'moderator-test-password'
})

afterAll(async () => {
  await promisify(server.close.bind(server))()
  if (originalAdminPassword === undefined) Reflect.deleteProperty(process.env, 'MEMEPLEX_ADMIN_PASSWORD')
  else process.env.MEMEPLEX_ADMIN_PASSWORD = originalAdminPassword
  if (originalModeratorPassword === undefined) Reflect.deleteProperty(process.env, 'MEMEPLEX_MODERATOR_PASSWORD')
  else process.env.MEMEPLEX_MODERATOR_PASSWORD = originalModeratorPassword
})

it.each([
  { method: 'POST', path: '/channel', body: { channel: null } },
  { method: 'POST', path: '/channel', body: { channel: { name: 'channel', langs: 'eng', withText: true } } },
  { method: 'DELETE', path: '/channel', body: { channel: ['channel'] } },
  { method: 'PUT', path: '/channel/memes/state', body: { channel: 'channel', state: '1' } },
  { method: 'POST', path: '/channelSuggestion/proceed', body: { channel: {} } },
  { method: 'DELETE', path: '/featuredChannel', body: { username: 123 } },
  { method: 'POST', path: '/featuredChannel/get', body: { username: ['channel'] } },
  { method: 'POST', path: '/featuredChannel', body: { username: 'channel', title: 'Title', timestamp: '100' } },
  { method: 'PUT', path: '/meme/state', body: { id: 'meme', state: 2 } },
  { method: 'PUT', path: '/blacklist', body: { words: ['keyword'] } },
  { method: 'DELETE', path: '/premium', body: { username: { name: 'user' } } },
  { method: 'PUT', path: '/premium', body: { username: 'user', untilDate: '2027-02-30' } },
])('returns 500 for malformed $method $path bodies before accessing storage', async ({ method, path, body }) => {
  const response = await fetch(baseUrl + path, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...body, password: 'admin-test-password' }),
  })
  expect(response.status).toBe(500)
  await response.text()
  expect(getDbConnection).not.toHaveBeenCalled()
  expect(setMemeState).not.toHaveBeenCalled()
  expect(setChannelMemesState).not.toHaveBeenCalled()
})

it.each([undefined, null, [], {}, 123, ''])('denies malformed credentials %j without running admin work', async password => {
  const response = await fetch(baseUrl + '/channel', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ password, channel: { name: 'channel', withText: false } }),
  })
  expect(response.status).toBe(403)
  await response.text()
  expect(getDbConnection).not.toHaveBeenCalled()
})

it('does not authenticate an omitted password when server credentials are unset', async () => {
  Reflect.deleteProperty(process.env, 'MEMEPLEX_ADMIN_PASSWORD')
  Reflect.deleteProperty(process.env, 'MEMEPLEX_MODERATOR_PASSWORD')
  const response = await fetch(baseUrl + '/channel', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ channel: { name: 'channel', withText: false } }),
  })
  expect(response.status).toBe(403)
  await response.text()
  expect(getDbConnection).not.toHaveBeenCalled()
})

it('preserves browser boolean flags and the existing omitted-language default', async () => {
  const response = await fetch(baseUrl + '/channel', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ password: 'admin-test-password', channel: { name: 'channel', withText: false } }),
  })
  expect(response.status).toBe(200)
  await response.text()
  expect(insertChannel).toHaveBeenCalledWith(expect.anything(), {
    name: 'channel', withText: 0, langs: 'eng', timestamp: 0,
  })
})

it('accepts the fractional timestamps emitted by the featured-channel form', async () => {
  const response = await fetch(baseUrl + '/featuredChannel', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ password: 'admin-test-password', username: 'channel', title: 'Title', comment: '', timestamp: 1700000000.5 }),
  })
  expect(response.status).toBe(200)
  await response.text()
  expect(upsertFeaturedChannel).toHaveBeenCalledWith(expect.anything(), {
    username: 'channel', title: 'Title', comment: '', timestamp: 1700000000.5,
  })
})

it('allows the declared visible state without treating zero as missing', async () => {
  const response = await fetch(baseUrl + '/meme/state', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ password: 'moderator-test-password', id: 'meme', state: 0 }),
  })
  expect(response.status).toBe(200)
  await response.text()
  expect(setMemeState).toHaveBeenCalledWith(undefined, 'meme', 0)
})
