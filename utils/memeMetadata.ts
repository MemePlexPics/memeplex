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
