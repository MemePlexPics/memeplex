import { errors } from '@elastic/elasticsearch'
import express from 'express'
import type { ErrorRequestHandler } from 'express'
import { readFile } from 'fs/promises'
import { once } from 'events'
import { promisify } from 'util'
import type { Server } from 'http'
import type { AddressInfo } from 'net'
import { createMemePageHandler } from '../services/servers/web/memePage'

let server: Server
let baseUrl: string
const text = 'Кот говорит: "Привет" & <script>alert(1)</script>\nЦена $& — 100'
const titleCases = [
  { id: 'short', text: '  A cat\n\twalks into a bar  ', title: 'A cat walks into a bar' },
  { id: 'special', text: '"<&> \' $& $$ $` $\'', title: '"<&> \' $& $$ $` $\'' },
  { id: 'empty', text: '', title: 'Meme' },
]
const htmlEntities: Record<string, string> = {
  '&amp;': '&',
  '&quot;': '"',
  '&lt;': '<',
  '&gt;': '>',
}
const decodeHtml = (value: string) => value.replace(/&(amp|quot|lt|gt);/g, entity => htmlEntities[entity])
const initialContent = (html: string) =>
  html.match(/<main class="meme-initial-content">([^]*?)<\/main>/)![1]

beforeAll(async () => {
  const app = express()
  const html = await readFile('frontend/index.html', 'utf8')
  app.get('/memes/:id', createMemePageHandler(html, 'https://memeplex.pics', async id => {
    if (id === 'missing') {
      throw new errors.ResponseError({
        statusCode: 404,
        body: { error: 'not found' },
        headers: {},
        meta: {},
      } as ConstructorParameters<typeof errors.ResponseError>[0])
    }
    if (id === 'unavailable') throw new Error('Search unavailable')
    return {
      fileName: id === 'quoted-image'
        ? 'data/media/cat" onerror="alert(1)&other.jpg'
        : `data/media/${id}.jpg`,
      text: { eng: titleCases.find(meme => meme.id === id)?.text ?? text },
    }
  }))
  const handleError: ErrorRequestHandler = (_error, _req, res, _next) => {
    res.status(500).send()
  }
  app.use(handleError)
  server = app.listen(0, '127.0.0.1')
  await once(server, 'listening')
  baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
})

afterAll(async () => {
  await promisify(server.close.bind(server))()
})

it('serves escaped meme text and an absolute image preview without JavaScript', async () => {
  const response = await fetch(`${baseUrl}/memes/cat`)
  expect(response.status).toBe(200)
  expect(response.headers.get('content-type')).toContain('text/html')
  const html = await response.text()
  const escaped = 'Кот говорит: &quot;Привет&quot; &amp; &lt;script&gt;alert(1)&lt;/script&gt;\nЦена $&amp; — 100'
  expect(html).toContain(`<meta name="description" content="${escaped}" />`)
  expect(html).toContain(`<meta property="og:description" content="${escaped}" />`)
  const title = decodeHtml(html.match(/<title>([^]*?)<\/title>/)![1])
  const ogTitle = decodeHtml(html.match(/<meta property="og:title" content="([^"]*)" \/>/)![1])
  expect(title).toMatch(/^Кот говорит: "Привет"/)
  expect(ogTitle).toBe(title)
  expect(html).not.toContain('<script>alert(1)</script>')
  expect(html).toContain('<meta property="og:image" content="https://memeplex.pics/data/media/cat.jpg" />')
  expect(html).toContain('<meta property="og:url" content="https://memeplex.pics/memes/cat" />')
  const content = initialContent(html)
  expect(content).toContain('<img src="https://memeplex.pics/data/media/cat.jpg"')
  expect(decodeHtml(content.match(/<p>([^]*?)<\/p>/)![1])).toBe(text)
  expect(content).not.toContain('<script>')
})

it.each(titleCases)('serves the $id title with unabridged descriptions', async meme => {
  const html = await (await fetch(`${baseUrl}/memes/${meme.id}`)).text()
  const title = decodeHtml(html.match(/<title>([^]*?)<\/title>/)![1])
  const ogTitle = decodeHtml(html.match(/<meta property="og:title" content="([^"]*)" \/>/)![1])
  expect(title).toBe(`${meme.title} | MemePlex`)
  expect(ogTitle).toBe(title)
  expect(decodeHtml(html.match(/<meta name="description" content="([^"]*)" \/>/)![1])).toBe(meme.text)
  expect(decodeHtml(html.match(/<meta property="og:description" content="([^"]*)" \/>/)![1])).toBe(meme.text)
  const content = initialContent(html)
  expect(decodeHtml(content.match(/alt="([^"]*)"/)![1])).toBe(meme.title)
  expect(decodeHtml(content.match(/<p>([^]*?)<\/p>/)![1])).toBe(meme.text)
})

it('keeps unusual meme IDs inside JSON data and URL path segments', async () => {
  const id = '</script><script>alert(1)</script>'
  const html = await (await fetch(`${baseUrl}/memes/${encodeURIComponent(id)}`)).text()
  const json = html.match(/<script id="meme-breadcrumbs" type="application\/ld\+json">([^]*?)<\/script>/)?.[1]
  expect(JSON.parse(json!).itemListElement[1]).toMatchObject({
    name: id,
    item: `https://memeplex.pics/memes/${encodeURIComponent(id)}`,
  })
  expect(html).not.toContain(id)
})

it('keeps quotes and ampersands in image paths inside the image URL', async () => {
  const html = await (await fetch(`${baseUrl}/memes/quoted-image`)).text()
  const image = initialContent(html).match(/<img src="([^"]*)" alt="([^"]*)" \/>/)
  expect(decodeHtml(image![1])).toBe(
    'https://memeplex.pics/data/media/cat%22%20onerror=%22alert(1)&other.jpg',
  )
  expect(initialContent(html)).not.toContain(' onerror="')
})

it('does not reuse another meme title, description or image when OCR text is empty', async () => {
  await fetch(`${baseUrl}/memes/cat`)
  const html = await (await fetch(`${baseUrl}/memes/empty`)).text()
  expect(html).toContain('<title>Meme | MemePlex</title>')
  expect(html).toContain('<meta property="og:title" content="Meme | MemePlex" />')
  expect(html).toContain('<meta name="description" content="" />')
  expect(html).toContain('<meta property="og:image" content="https://memeplex.pics/data/media/empty.jpg" />')
  expect(initialContent(html)).toContain('<img src="https://memeplex.pics/data/media/empty.jpg" alt="Meme" />')
  expect(initialContent(html)).toContain('<p></p>')
})

it('returns a real 404 for a missing meme instead of an indexable generic page', async () => {
  expect((await fetch(`${baseUrl}/memes/missing`)).status).toBe(404)
})

it('passes backend failures to the error handler instead of returning a generic preview', async () => {
  expect((await fetch(`${baseUrl}/memes/unavailable`)).status).toBe(500)
})
