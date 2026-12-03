jest.mock('../constants', () => ({ ELASTIC_INDEX: 'image_text' }))

import { promises as fs } from 'fs'
import path from 'path'
import type { Client } from '@elastic/elasticsearch'
import { generateSitemaps, getLatestSitemapDay } from '../utils/sitemap'

type Document = { id: string; timestamp: number }
type Hit = { _id: string; _source?: { timestamp: number } }
type Response = {
  _scroll_id?: string
  timed_out: boolean
  _shards: { total: number; successful: number; failed: number }
  hits: { hits: Hit[] }
}
type SearchRequest = {
  size: number
  scroll?: string
  track_total_hits?: boolean | number
  query?: { range?: { timestamp: { gte: string; lt: string; format: string } } }
}

const response = (hits: Hit[], scrollId?: string): Response => ({
  _scroll_id: scrollId,
  timed_out: false,
  _shards: { total: 1, successful: 1, failed: 0 },
  hits: { hits },
})

const elastic = (documents: Document[]) => {
  let nextId = 0
  const sessions = new Map<string, { documents: Document[]; offset: number; size: number }>()
  const nextPage = (session: { documents: Document[]; offset: number; size: number }) => {
    const hits = session.documents.slice(session.offset, session.offset + session.size).map(doc => ({ _id: doc.id }))
    session.offset += session.size
    const scrollId = `scroll-${++nextId}`
    sessions.set(scrollId, session)
    return response(hits, scrollId)
  }
  const search = jest.fn(async (request: SearchRequest): Promise<Response> => {
    if (!request.scroll) {
      const oldest = documents.reduce<Document | undefined>((oldest, doc) =>
        !oldest || doc.timestamp < oldest.timestamp ? doc : oldest, undefined)
      return response(oldest ? [{ _id: oldest.id, _source: { timestamp: oldest.timestamp } }] : [])
    }
    if (request.track_total_hits === false) {
      throw new Error('disabling track_total_hits is not allowed in a scroll context')
    }
    const range = request.query!.range!.timestamp
    const matches = documents.filter(doc => doc.timestamp >= Number(range.gte) && doc.timestamp < Number(range.lt))
    return nextPage({ documents: matches, offset: 0, size: request.size })
  })
  const scroll = jest.fn(async ({ scroll_id }: { scroll_id: string }): Promise<Response> => {
    const session = sessions.get(scroll_id)!
    sessions.delete(scroll_id)
    return nextPage(session)
  })
  const clearScroll = jest.fn(async ({ scroll_id }: { scroll_id: string }) => {
    sessions.delete(scroll_id)
    return { succeeded: true, num_freed: 1 }
  })
  return { client: { search, scroll, clearScroll } as unknown as Client, search, scroll, clearScroll, sessions }
}

let directory: string
let temporaryDirectory: string
const now = new Date('2026-12-03T15:22:00Z')
const dayStart = Date.parse('2026-12-03T00:00:00Z') / 1000
const options = () => ({ publicPath: directory, domain: 'example.test', now })
const sitemap = (file: string) => fs.readFile(path.join(directory, 'sitemaps', file), 'utf8')
const indexXml = () => fs.readFile(path.join(directory, 'sitemap.xml'), 'utf8')
const locations = (xml: string) => [...xml.matchAll(/<loc>([^<]*)<\/loc>/g)].map(match => match[1])
const indexedFiles = (xml: string) => locations(xml).map(url => decodeURIComponent(new URL(url).pathname.split('/').at(-1)!))
const dayFiles = async () => (await fs.readdir(path.join(directory, 'sitemaps'))).filter(file => /^\d.*\.xml$/.test(file)).sort()

beforeEach(async () => {
  temporaryDirectory = await fs.mkdtemp('/dev/shm/memeplex-sitemap-')
  directory = temporaryDirectory
})

afterEach(async () => {
  await fs.rm(temporaryDirectory, { recursive: true, force: true })
})

it('writes every result beyond 10,000 using bounded scroll pages and clears the final cursor', async () => {
  const documents = Array.from({ length: 10_037 }, (_, index) => ({ id: `meme-${index}`, timestamp: dayStart + 1 }))
  const backend = elastic(documents)
  await generateSitemaps(backend.client, options())
  const urls = locations(await sitemap('2026-12-03.xml'))
  expect(urls).toEqual(documents.map(doc => `https://example.test/memes/${doc.id}`))
  expect(backend.sessions.size).toBe(0)
})

it('splits urlsets at the URL limit and indexes every part without losing or duplicating URLs', async () => {
  const documents = Array.from({ length: 7 }, (_, index) => ({ id: String(index), timestamp: dayStart }))
  const backend = elastic(documents)
  await generateSitemaps(backend.client, { ...options(), maxUrls: 2 })
  const files = indexedFiles(await indexXml())
  const urls: string[] = []
  for (const file of files) {
    const xml = await sitemap(file)
    expect(locations(xml).length).toBeLessThanOrEqual(2)
    urls.push(...locations(xml).filter(url => new URL(url).pathname.startsWith('/memes/')))
  }
  expect(urls.sort()).toEqual(documents.map(doc => `https://example.test/memes/${doc.id}`).sort())
})

it('splits at the uncompressed byte limit including XML headers and footers', async () => {
  const documents = Array.from({ length: 5 }, (_, index) => ({ id: `кот-${index}-${'x'.repeat(40)}`, timestamp: dayStart }))
  await generateSitemaps(elastic(documents).client, { ...options(), maxBytes: 400 })
  const urls: string[] = []
  for (const file of indexedFiles(await indexXml())) {
    const xml = await sitemap(file)
    expect(Buffer.byteLength(xml)).toBeLessThanOrEqual(400)
    if (file.startsWith('2026-')) urls.push(...locations(xml))
  }
  expect(urls.sort()).toEqual(documents.map(doc => `https://example.test/memes/${encodeURIComponent(doc.id)}`).sort())
})

it('selects the latest real date regardless of listing order, ignoring non-date and future filenames', () => {
  expect(getLatestSitemapDay([
    '2026-12-02-9.xml', '2026-02-30.xml', '2026-12-01.xml', 'notes.txt',
    'static.xml', '2026-12-02.xml', '2027-01-01.xml', '2026-11-30.xml',
  ], '2026-12-03')).toBe('2026-12-02')
})

it('refreshes the latest existing day through today, preserving older names and removing obsolete split parts', async () => {
  const output = path.join(directory, 'sitemaps')
  await fs.mkdir(output)
  await fs.writeFile(path.join(output, '2026-12-02-2.xml'), 'stale second part')
  await fs.writeFile(path.join(output, '2026-12-01.xml'), 'older sitemap left untouched')
  await fs.writeFile(path.join(output, '2026-12-02.xml'), 'partial newest day')
  await fs.writeFile(path.join(output, 'notes.txt'), 'not a sitemap')
  const documents = [
    { id: 'late-yesterday', timestamp: dayStart - 1 },
    { id: 'today', timestamp: dayStart },
  ]
  const backend = elastic(documents)
  await generateSitemaps(backend.client, options())
  expect(locations(await sitemap('2026-12-02.xml'))).toEqual(['https://example.test/memes/late-yesterday'])
  expect(locations(await sitemap('2026-12-03.xml'))).toEqual(['https://example.test/memes/today'])
  expect(await sitemap('2026-12-01.xml')).toBe('older sitemap left untouched')
  expect(indexedFiles(await indexXml()).filter(file => /^\d/.test(file))).toEqual([
    '2026-12-01.xml', '2026-12-02.xml', '2026-12-03.xml',
  ])
  expect(await fs.readFile(path.join(output, 'notes.txt'), 'utf8')).toBe('not a sitemap')
  documents.push({ id: 'new-arrival', timestamp: dayStart + 60 })
  await generateSitemaps(backend.client, options())
  expect(locations(await sitemap('2026-12-03.xml'))).toEqual([
    'https://example.test/memes/today', 'https://example.test/memes/new-arrival',
  ])
})

it('can explicitly rebuild historical truncated files without discarding legacy sitemap URLs', async () => {
  const output = path.join(directory, 'sitemaps')
  await fs.mkdir(output)
  await fs.writeFile(path.join(output, '2026-12-01.xml'), 'deleted documents')
  await fs.writeFile(path.join(output, '2026-12-02.xml'), 'historically truncated day')
  await fs.writeFile(path.join(output, '2026-12-02-2.xml'), 'obsolete part')
  await fs.writeFile(path.join(output, '2026-12-03.xml'), 'newest day')
  const backend = elastic([
    { id: 'previously-missing', timestamp: dayStart - 1 },
    { id: 'today', timestamp: dayStart },
  ])
  await generateSitemaps(backend.client, { ...options(), rebuild: true })
  expect(locations(await sitemap('2026-12-02.xml'))).toEqual(['https://example.test/memes/previously-missing'])
  expect(locations(await sitemap('2026-12-03.xml'))).toEqual(['https://example.test/memes/today'])
  expect(await dayFiles()).toEqual(['2026-12-02.xml', '2026-12-03.xml'])
  expect(indexedFiles(await indexXml())).toEqual(['2026-12-02.xml', '2026-12-03.xml', 'static.xml'])
})

it('uses epoch seconds and half-open UTC days, including midnight exactly once', async () => {
  const backend = elastic([
    { id: 'yesterday-start', timestamp: dayStart - 86_400 },
    { id: 'yesterday-end', timestamp: dayStart - 1 },
    { id: 'midnight', timestamp: dayStart },
    { id: 'today-end', timestamp: dayStart + 86_399 },
    { id: 'tomorrow', timestamp: dayStart + 86_400 },
  ])
  await generateSitemaps(backend.client, { ...options(), now: new Date('2026-12-03T00:15:00+14:00') })
  // The supplied wall-clock date is December 3, but UTC is still December 2.
  expect(await dayFiles()).toEqual(['2026-12-02.xml'])
  expect(locations(await sitemap('2026-12-02.xml'))).toEqual([
    'https://example.test/memes/yesterday-start', 'https://example.test/memes/yesterday-end',
  ])
  await generateSitemaps(backend.client, options())
  expect(locations(await sitemap('2026-12-03.xml'))).toEqual([
    'https://example.test/memes/midnight', 'https://example.test/memes/today-end',
  ])
})

it('does not mistake a zero timestamp for an empty index and writes valid empty days', async () => {
  const backend = elastic([{ id: 'epoch', timestamp: 0 }])
  await generateSitemaps(backend.client, { ...options(), now: new Date('1970-01-02T12:00:00Z') })
  expect(locations(await sitemap('1970-01-01.xml'))).toEqual(['https://example.test/memes/epoch'])
  const empty = await sitemap('1970-01-02.xml')
  expect(locations(empty)).toEqual([])
  expect(indexedFiles(await indexXml()).filter(file => /^\d/.test(file))).toEqual([
    '1970-01-01.xml', '1970-01-02.xml',
  ])
})

it('URL-encodes meme IDs as path segments and XML-escapes the resulting locations', async () => {
  const id = `кот /?&<>"'#%`
  await generateSitemaps(elastic([{ id, timestamp: dayStart }]).client, options())
  const xml = await sitemap('2026-12-03.xml')
  const encoded = encodeURIComponent(id).replace(/'/g, '&apos;')
  expect(locations(xml)).toEqual([`https://example.test/memes/${encoded}`])
  expect(decodeURIComponent(locations(xml)[0].replace(/&apos;/g, "'").split('/memes/')[1])).toBe(id)
})

it('clears the last cursor and leaves published sitemaps untouched when pagination fails', async () => {
  const output = path.join(directory, 'sitemaps')
  await fs.mkdir(output)
  await fs.writeFile(path.join(output, '2026-12-03.xml'), 'previous day')
  await fs.writeFile(path.join(directory, 'sitemap.xml'), 'previous index')
  const backend = elastic([{ id: 'partial', timestamp: dayStart }])
  backend.scroll.mockRejectedValueOnce(new Error('scroll failed'))
  await expect(generateSitemaps(backend.client, options())).rejects.toThrow('scroll failed')
  expect(backend.sessions.size).toBe(0)
  expect(await sitemap('2026-12-03.xml')).toBe('previous day')
  expect(await indexXml()).toBe('previous index')
})

it('preserves the published files and releases the scroll when a URL exceeds the size limit', async () => {
  await fs.mkdir(path.join(directory, 'sitemaps'))
  await fs.writeFile(path.join(directory, 'sitemaps', '2026-12-03.xml'), 'previous day')
  await fs.writeFile(path.join(directory, 'sitemap.xml'), 'previous index')
  const backend = elastic([{ id: 'x'.repeat(1000), timestamp: dayStart }])
  await expect(generateSitemaps(backend.client, { ...options(), maxBytes: 400 })).rejects.toThrow('size limit')
  expect(backend.sessions.size).toBe(0)
  expect(await sitemap('2026-12-03.xml')).toBe('previous day')
  expect(await indexXml()).toBe('previous index')
})

it.each(['timeout', 'shard failure'])('preserves published files and releases the scroll after %s', async failure => {
  await fs.mkdir(path.join(directory, 'sitemaps'))
  await fs.writeFile(path.join(directory, 'sitemaps', '2026-12-03.xml'), 'previous day')
  await fs.writeFile(path.join(directory, 'sitemap.xml'), 'previous index')
  const backend = elastic([{ id: 'partial', timestamp: dayStart }])
  const nextPage = backend.scroll.getMockImplementation()!
  backend.scroll.mockImplementationOnce(async request => {
    const page = await nextPage(request)
    if (failure === 'timeout') page.timed_out = true
    else page._shards.failed = 1
    return page
  })
  await expect(generateSitemaps(backend.client, options())).rejects.toThrow('incomplete sitemap search')
  expect(backend.sessions.size).toBe(0)
  expect(await sitemap('2026-12-03.xml')).toBe('previous day')
  expect(await indexXml()).toBe('previous index')
})
