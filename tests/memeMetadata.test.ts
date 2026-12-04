import { getMemeTitle } from '../utils/memeMetadata'

it('normalizes whitespace and control noise into a readable single-line title', () => {
  expect(getMemeTitle('  A cat\n\t walks\r\ninto\u00a0a bar  ')).toBe('A cat walks into a bar')
  expect(getMemeTitle('\u0000A\u0007cat\u007fwalks\u0085into\u009fa bar\u001b')).toBe('A cat walks into a bar')
})

it.each([undefined, '', ' \n\t\u00a0', '\u0000\u007f\u009f'])('uses a fallback for empty OCR %p', text => {
  expect(getMemeTitle(text)).toBe('Meme')
})

it.each([
  'Кот говорит: «Привет!»',
  '猫が鳥を見ている',
  'می\u200cروم',
  'क्\u200dष 👩🏽\u200d💻 ❤️ 👨\u200d👩\u200d👧\u200d👦',
])('preserves multilingual text and emoji: %s', text => {
  expect(getMemeTitle(text)).toBe(text)
})

it('shortens at a word boundary instead of cutting a readable word', () => {
  expect(getMemeTitle('The curious cat watches birds from the kitchen window through the rain'))
    .toBe('The curious cat watches birds from the kitchen window…')
  expect(getMemeTitle('The curious cat watches birds from the kitchen window every morning'))
    .toBe('The curious cat watches birds from the kitchen window every…')
})

it.each(['a', '猫', '😀'])('bounds titles without spaces while preserving complete characters: %s', character => {
  expect(getMemeTitle(character.repeat(60))).toBe(character.repeat(60))
  expect(getMemeTitle(character.repeat(61))).toBe(character.repeat(59) + '…')
  expect(getMemeTitle(character.repeat(1000))).toBe(character.repeat(59) + '…')
})

it('does not split a surrogate pair at the truncation boundary', () => {
  expect(getMemeTitle('a'.repeat(58) + '😀bc')).toBe('a'.repeat(58) + '😀…')
  expect(getMemeTitle('a'.repeat(59) + '😀b')).toBe('a'.repeat(59) + '…')
})
