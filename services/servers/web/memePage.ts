import { errors } from '@elastic/elasticsearch'
import type { RequestHandler } from 'express'
import { getMemeBreadcrumbs, getMemeTitle } from '../../../utils/memeMetadata'

type MemePreview = {
  fileName: string
  text: { eng: string }
}

const escapeAttribute = (value: string) => value
  .replace(/&/g, '&amp;')
  .replace(/"/g, '&quot;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')

export const createMemePageHandler = (
  html: string,
  origin: string,
  loadMeme: (id: string) => Promise<MemePreview>,
): RequestHandler => async (req, res, next) => {
  try {
    const meme = await loadMeme(req.params.id)
    const imageTitle = escapeAttribute(getMemeTitle(meme.text.eng))
    const title = `${imageTitle} | MemePlex`
    const description = escapeAttribute(meme.text.eng)
    const image = escapeAttribute(new URL('/' + meme.fileName, origin).href)
    const pageUrl = new URL('/memes/' + encodeURIComponent(req.params.id), origin).href
    const url = escapeAttribute(pageUrl)
    const breadcrumbs = JSON.stringify(getMemeBreadcrumbs(req.params.id, origin)).replace(/</g, '\\u003c')
    const metadata = `<meta name="description" content="${description}" />
    <meta name="robots" content="max-image-preview:large" />
    <meta property="og:type" content="website" />
    <meta property="og:title" content="${title}" />
    <meta property="og:description" content="${description}" />
    <meta property="og:url" content="${url}" />
    <meta property="og:image" content="${image}" />
    <meta name="twitter:card" content="summary_large_image" />
    <link rel="canonical" href="${url}" />
    <script id="meme-breadcrumbs" type="application/ld+json">${breadcrumbs}</script>`
    const content = `<main class="meme-initial-content">
      <img src="${image}" alt="${imageTitle}" />
      <p>${description}</p>
    </main>`
    res.type('html').send(html
      .replace('<title>MemePlex</title>', () => `<title>${title}</title>`)
      .replace(/<meta\s+name="description"\s+content="[^"]*"\s*\/?>/, () => metadata)
      .replace('<div id="root"></div>', () => `<div id="root">${content}</div>`))
  } catch (error) {
    if (error instanceof errors.ResponseError && error.statusCode === 404) {
      res.status(404).send()
      return
    }
    next(error)
  }
}
