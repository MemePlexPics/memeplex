import { promises as fs } from 'fs'
import type { FileHandle } from 'fs/promises'
import path from 'path'
import type { Client } from '@elastic/elasticsearch'
import { ELASTIC_INDEX } from '../constants'

const MAX_URLS = 50_000
const MAX_BYTES = 50 * 1024 * 1024
const DAY_SECONDS = 86_400
const SCROLL_KEEP_ALIVE = '2m'
const XML_HEADER = '<?xml version="1.0" encoding="UTF-8"?>\n'
const URLSET_HEADER = `${XML_HEADER}<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">\n`
const URLSET_FOOTER = '</urlset>\n'

const escapeXml = (value: string) => value.replace(/[&<>"']/g, character => ({
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&apos;',
})[character]!)

const sitemapDay = (file: string) => {
  const match = /^(\d{4}-\d{2}-\d{2})(?:-[1-9]\d*)?\.xml$/.exec(file)
  if (!match) return undefined
  const timestamp = Date.parse(`${match[1]}T00:00:00Z`)
  return Number.isFinite(timestamp) && new Date(timestamp).toISOString().slice(0, 10) === match[1]
    ? match[1]
    : undefined
}

export const getLatestSitemapDay = (files: string[], today: string) => {
  let latest: string | undefined
  for (const file of files) {
    const day = sitemapDay(file)
    if (day && day <= today && (!latest || day > latest)) latest = day
  }
  return latest
}

const assertComplete = (response: { timed_out?: boolean; _shards: { failed: number } }) => {
  if (response.timed_out || response._shards.failed) {
    throw new Error('Elasticsearch returned an incomplete sitemap search')
  }
}

async function* dailyEntries(client: Client, start: number, origin: string) {
  let scrollId: string | undefined
  const day = new Date(start * 1000).toISOString().slice(0, 10)
  try {
    let response = await client.search<{ fileName?: string }>({
      index: ELASTIC_INDEX,
      size: 1000,
      scroll: SCROLL_KEEP_ALIVE,
      sort: ['_doc'],
      _source: ['fileName'],
      allow_partial_search_results: false,
      query: {
        range: {
          timestamp: {
            gte: String(start),
            lt: String(start + DAY_SECONDS),
            format: 'epoch_second',
          },
        },
      },
    })
    while (true) {
      scrollId = response._scroll_id ?? scrollId
      assertComplete(response)
      if (!response.hits.hits.length) break
      if (!scrollId) throw new Error('Elasticsearch did not return a sitemap scroll ID')
      for (const hit of response.hits.hits) {
        if (hit._id === undefined) throw new Error('Elasticsearch returned a meme without an ID')
        const url = `${origin}/memes/${encodeURIComponent(hit._id)}`
        const fileName = hit._source?.fileName
        const image = fileName
          ? `<image:image><image:loc>${escapeXml(new URL(`/${fileName}`, origin).href)}</image:loc></image:image>`
          : ''
        yield `  <url><loc>${escapeXml(url)}</loc><lastmod>${day}</lastmod>${image}</url>\n`
      }
      response = await client.scroll<{ fileName?: string }>({ scroll_id: scrollId, scroll: SCROLL_KEEP_ALIVE })
    }
  } finally {
    if (scrollId) await client.clearScroll({ scroll_id: scrollId })
  }
}

// Buffer a small amount of XML, not an entire day (or a 50MB sitemap).
const writeUrlsets = async (
  directory: string,
  basename: string,
  entries: AsyncIterable<string> | Iterable<string>,
  maxUrls: number,
  maxBytes: number,
) => {
  const files: string[] = []
  const envelopeBytes = Buffer.byteLength(URLSET_HEADER + URLSET_FOOTER)
  let handle: FileHandle | undefined
  let count = 0
  let bytes = envelopeBytes
  let buffer: string[] = []
  let bufferedBytes = 0
  const flush = async () => {
    if (!buffer.length) return
    await handle!.writeFile(buffer.join(''))
    buffer = []
    bufferedBytes = 0
  }
  const open = async () => {
    const file = `${basename}${files.length ? `-${files.length + 1}` : ''}.xml`
    handle = await fs.open(path.join(directory, file), 'w')
    files.push(file)
    await handle.writeFile(URLSET_HEADER)
    count = 0
    bytes = envelopeBytes
  }
  const finish = async () => {
    await flush()
    await handle!.writeFile(URLSET_FOOTER)
    await handle!.close()
    handle = undefined
  }
  try {
    await open()
    for await (const entry of entries) {
      const entryBytes = Buffer.byteLength(entry)
      if (envelopeBytes + entryBytes > maxBytes) {
        throw new Error('A sitemap URL exceeds the uncompressed sitemap size limit')
      }
      if (count === maxUrls || bytes + entryBytes > maxBytes) {
        await finish()
        await open()
      }
      buffer.push(entry)
      bufferedBytes += entryBytes
      count++
      bytes += entryBytes
      if (bufferedBytes >= 64 * 1024) await flush()
    }
    await finish()
    return files
  } finally {
    if (handle) await handle.close()
  }
}

export const generateSitemaps = async (
  client: Client,
  options: {
    publicPath: string
    domain: string
    now?: Date
    rebuild?: boolean
    maxUrls?: number
    maxBytes?: number
  },
) => {
  const maxUrls = options.maxUrls ?? MAX_URLS
  const maxBytes = options.maxBytes ?? MAX_BYTES
  if (!Number.isInteger(maxUrls) || maxUrls < 1 || maxUrls > MAX_URLS ||
      !Number.isInteger(maxBytes) || maxBytes < Buffer.byteLength(URLSET_HEADER + URLSET_FOOTER) || maxBytes > MAX_BYTES) {
    throw new Error('Invalid sitemap limits')
  }
  const origin = new URL(`https://${options.domain}`).origin
  const today = (options.now ?? new Date()).toISOString().slice(0, 10)
  const end = Date.parse(`${today}T00:00:00Z`) / 1000
  const directory = path.join(options.publicPath, 'sitemaps')
  await fs.mkdir(directory, { recursive: true })
  const existingFiles = await fs.readdir(directory)
  const files = new Set(options.rebuild ? [] : existingFiles.filter(file => sitemapDay(file)))
  const latest = options.rebuild ? undefined : getLatestSitemapDay(existingFiles, today)
  let start: number | undefined
  if (latest) {
    // Refresh the newest existing day, including today: it may be only partially indexed.
    start = Date.parse(`${latest}T00:00:00Z`) / 1000
  } else {
    const response = await client.search<{ timestamp: number }>({
      index: ELASTIC_INDEX,
      size: 1,
      sort: { timestamp: 'asc' },
      _source: ['timestamp'],
      allow_partial_search_results: false,
      query: { exists: { field: 'timestamp' } },
    })
    assertComplete(response)
    const timestamp = response.hits.hits[0]?._source?.timestamp
    if (timestamp !== undefined) start = Math.floor(timestamp / DAY_SECONDS) * DAY_SECONDS
  }

  const staging = await fs.mkdtemp(path.join(directory, '.sitemap-'))
  const replacements: string[] = []
  const obsolete = new Set(existingFiles.filter(file =>
    /^static(?:-[1-9]\d*)?\.xml$/.test(file) || (options.rebuild && sitemapDay(file)),
  ))
  try {
    const staticFiles = await writeUrlsets(staging, 'static', ['', 'channelList', 'about'].map(page =>
      `  <url><loc>${escapeXml(`${origin}/${page}`)}</loc></url>\n`,
    ), maxUrls, maxBytes)
    for (const file of staticFiles) {
      files.add(file)
      replacements.push(file)
      obsolete.delete(file)
    }
    if (start !== undefined) {
      for (let timestamp = start; timestamp <= end; timestamp += DAY_SECONDS) {
        const day = new Date(timestamp * 1000).toISOString().slice(0, 10)
        const dailyFiles = await writeUrlsets(staging, day, dailyEntries(client, timestamp, origin), maxUrls, maxBytes)
        if (timestamp === start) {
          for (const file of existingFiles) {
            if (sitemapDay(file) === day) {
              files.delete(file)
              obsolete.add(file)
            }
          }
        }
        for (const file of dailyFiles) {
          files.add(file)
          replacements.push(file)
          obsolete.delete(file)
        }
      }
    }
    if (files.size > MAX_URLS) throw new Error('The sitemap index exceeds 50,000 sitemaps')
    const index = `${XML_HEADER}<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${[...files].sort().map(file =>
      `  <sitemap><loc>${escapeXml(`${origin}/sitemaps/${encodeURIComponent(file)}`)}</loc></sitemap>\n`,
    ).join('')}</sitemapindex>\n`
    if (Buffer.byteLength(index) > MAX_BYTES) throw new Error('The sitemap index exceeds 50MB')
    await fs.writeFile(path.join(staging, 'sitemap.xml'), index)
    // Publish only after every search and write succeeded; retain legacy YYYY-MM-DD.xml URLs.
    for (const file of replacements) await fs.rename(path.join(staging, file), path.join(directory, file))
    await fs.rename(path.join(staging, 'sitemap.xml'), path.join(options.publicPath, 'sitemap.xml'))
    for (const file of obsolete) await fs.unlink(path.join(directory, file))
  } finally {
    await fs.rm(staging, { recursive: true, force: true })
  }
}
