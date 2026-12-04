const MAX_MEME_TITLE_LENGTH = 60

export const getMemeTitle = (text?: string) => {
  const normalized = text?.replace(/[\s\p{Cc}]+/gu, ' ').trim() || 'Meme'
  let end = 0
  let lastCharacterStart = 0
  for (let length = 0; length < MAX_MEME_TITLE_LENGTH && end < normalized.length; length++) {
    lastCharacterStart = end
    end += normalized.codePointAt(end)! > 0xffff ? 2 : 1
  }
  if (end === normalized.length) return normalized
  const wordBoundary = normalized.lastIndexOf(' ', lastCharacterStart)
  return normalized.slice(0, wordBoundary > 0 ? wordBoundary : lastCharacterStart).trimEnd() + '…'
}

export const getMemeBreadcrumbs = (id: string, origin: string) => ({
  '@context': 'https://schema.org',
  '@type': 'BreadcrumbList',
  itemListElement: [
    { '@type': 'ListItem', position: 1, name: 'MemePlex', item: new URL('/', origin).href },
    {
      '@type': 'ListItem',
      position: 2,
      name: id,
      item: new URL('/memes/' + encodeURIComponent(id), origin).href,
    },
  ],
})
