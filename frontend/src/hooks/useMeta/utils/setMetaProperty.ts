export const setMetaProperty = (name: string, content: string) => {
  const attribute = name.startsWith('og:') ? 'property' : 'name'
  let tag = document.querySelector(`meta[${attribute}="${name}"]`)
  if (!tag) {
    const head = document.getElementsByTagName('head')[0]
    tag = document.createElement('meta')
    tag.setAttribute(attribute, name)
    head.appendChild(tag)
  }
  tag.setAttribute('content', content)
}
