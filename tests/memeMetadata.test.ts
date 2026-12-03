import { getMemeTitle } from '../utils/memeMetadata'

it('normalizes mixed whitespace into a readable single-line title', () => {
  expect(getMemeTitle('  A cat\n\t walks\r\ninto\u00a0a bar  ')).toBe('A cat walks into a bar')
})

it('does not split a surrogate pair at the truncation boundary', () => {
  expect(getMemeTitle('a'.repeat(58) + '😀bc')).toBe('a'.repeat(58) + '😀…')
  expect(getMemeTitle('a'.repeat(59) + '😀b')).toBe('a'.repeat(59) + '…')
})
