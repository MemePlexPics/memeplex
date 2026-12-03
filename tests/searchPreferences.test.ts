import express from 'express'
import { once } from 'events'
import type { Server } from 'http'
import type { AddressInfo } from 'net'
import { promisify } from 'util'
import { shouldDefaultToEnglishOnly } from '../utils/englishOnlyPreference'
import { searchPreferences } from '../services/servers/web/searchPreferences'

it.each(['RU', 'UA', 'BY', 'ru', 'ua', 'by'])(
  'defaults to all memes for %s IP country even with English locale',
  country => {
    expect(shouldDefaultToEnglishOnly(country, ['en-US'])).toBe(false)
  },
)

it.each([
  'ru',
  'uk',
  'be',
  'ru-RU',
  'uk-UA',
  'be-BY',
  'RU-ru',
  'ru_US',
  'uk-Latn-US',
  'en-RU',
  'en-UA',
  'en-BY',
])('defaults to all memes for %s locale outside the three countries', language => {
  expect(shouldDefaultToEnglishOnly('US', ['en-US', language])).toBe(false)
})

it.each([
  ['US', ['en-US']],
  ['GB', ['en-GB']],
  ['FR', ['fr-FR']],
  ['KZ', ['kk-KZ']],
  [undefined, []],
  ['XX', ['*', '', 'not_a_locale!']],
] as const)('defaults to English only for country %s and locales %s', (country, languages) => {
  expect(shouldDefaultToEnglishOnly(country, languages)).toBe(true)
})

let server: Server
let baseUrl: string
beforeAll(async () => {
  const app = express()
  app.get('/searchPreferences', searchPreferences)
  server = app.listen(0, '127.0.0.1')
  await once(server, 'listening')
  baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
})
afterAll(async () => {
  await promisify(server.close.bind(server))()
})

it.each(['RU', 'UA', 'BY'])(
  'applies the %s geolocation header to the website preference response',
  async country => {
    const response = await fetch(`${baseUrl}/searchPreferences?languages=en-US`, {
      headers: { 'CF-IPCountry': country, 'Accept-Language': 'en-US,en;q=0.9' },
    })
    expect(await response.json()).toEqual({ englishOnly: false })
    expect(response.headers.get('cache-control')).toBe('private, no-store')
    expect(response.headers.get('vary')).toBe('Accept-Language, CF-IPCountry')
  },
)

it('honors every accepted language, not only the highest-priority one', async () => {
  const response = await fetch(`${baseUrl}/searchPreferences`, {
    headers: { 'CF-IPCountry': 'DE', 'Accept-Language': 'en-US,uk;q=0.8' },
  })
  expect(await response.json()).toEqual({ englishOnly: false })
})

it('uses supplied browser or selected-site locales when the header has only English', async () => {
  const response = await fetch(`${baseUrl}/searchPreferences?languages=en-US,be`, {
    headers: { 'CF-IPCountry': 'GB', 'Accept-Language': 'en-GB' },
  })
  expect(await response.json()).toEqual({ englishOnly: false })
})

it('ignores explicitly rejected languages and invalid locale tags', async () => {
  const response = await fetch(`${baseUrl}/searchPreferences?languages=not_a_locale!`, {
    headers: { 'CF-IPCountry': 'US', 'Accept-Language': 'en-US,ru;q=0' },
  })
  expect(await response.json()).toEqual({ englishOnly: true })
})

it('uses locales without country information and returns a default when both are missing', async () => {
  const localized = await fetch(`${baseUrl}/searchPreferences?languages=ru-RU`)
  expect(await localized.json()).toEqual({ englishOnly: false })
  const unknown = await fetch(`${baseUrl}/searchPreferences`)
  expect(await unknown.json()).toEqual({ englishOnly: true })
})

it('does not reuse the preceding visitor country or preference', async () => {
  const all = await fetch(`${baseUrl}/searchPreferences`, { headers: { 'CF-IPCountry': 'UA' } })
  expect(await all.json()).toEqual({ englishOnly: false })
  const english = await fetch(`${baseUrl}/searchPreferences`, { headers: { 'CF-IPCountry': 'US' } })
  expect(await english.json()).toEqual({ englishOnly: true })
})
