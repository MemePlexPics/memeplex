const cyrillic = /\p{Script=Cyrillic}/u

export const containsCyrillic = (text?: string | null): boolean =>
  text != null && cyrillic.test(text)
