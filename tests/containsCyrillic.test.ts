import { containsCyrillic } from '../utils/containsCyrillic'

describe('Cyrillic text exclusion', () => {
  test.each([
    'Русский',
    'Українська Єє Іі Її Ґґ',
    'Беларуская Ўў',
    'English caption\nРусский OCR',
    'Український caption\nEnglish OCR',
    'aаa',
    '\u0500',
    '\uA640',
    '\u{1E030}',
    'a'.repeat(40_000) + 'я',
  ])('rejects Cyrillic anywhere in caption/OCR text (case %#)', text => {
    expect(containsCyrillic(text)).toBe(true)
    expect(containsCyrillic(text)).toBe(true)
  })

  test.each(['English café 123', 'Ελληνικά 日本語', '😀', '', null, undefined])(
    'does not confuse non-Cyrillic text with English-language detection (case %#)',
    text => {
      expect(containsCyrillic(text)).toBe(false)
    },
  )
})
