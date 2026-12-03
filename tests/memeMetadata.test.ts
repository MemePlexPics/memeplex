import { getMemeTitle } from '../utils/memeMetadata'

it.each([
  ['A cat walks into a bar', 'A cat walks into a bar'],
  ['  A cat\n\t walks\r\ninto\u00a0a bar  ', 'A cat walks into a bar'],
  ['Кот говорит: привет', 'Кот говорит: привет'],
  ['"<&> \' $& $$ $` $\'', '"<&> \' $& $$ $` $\''],
])('normalizes title text without changing its content: %s', (text, expected) => {
  expect(getMemeTitle(text)).toBe(expected)
})

it.each([undefined, '', ' \n\t\r\u00a0 '])('falls back to Meme for absent or blank text: %s', text => {
  expect(getMemeTitle(text)).toBe('Meme')
})

it.each(['a', '猫', '😀'])('keeps exactly 60 Unicode characters without an ellipsis: %s', character => {
  const text = character.repeat(60)
  expect(getMemeTitle(text)).toBe(text)
})

it.each(['a', '猫', '😀'])('limits longer titles to 59 Unicode characters and an ellipsis: %s', character => {
  expect(getMemeTitle(character.repeat(80))).toBe(character.repeat(59) + '…')
})

it('does not split a surrogate pair at the truncation boundary', () => {
  expect(getMemeTitle('a'.repeat(58) + '😀bc')).toBe('a'.repeat(58) + '😀…')
  expect(getMemeTitle('a'.repeat(59) + '😀b')).toBe('a'.repeat(59) + '…')
})

it('does not leave a space before a truncation ellipsis', () => {
  expect(getMemeTitle('a'.repeat(58) + ' bc')).toBe('a'.repeat(58) + '…')
})
