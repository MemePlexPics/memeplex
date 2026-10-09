import { selectRecipients, validateBroadcast } from '../utils/broadcaster'
import type { Broadcast } from '../utils/broadcaster'

const recipients = [
  { id: 10, user: '@first' },
  { id: 25, user: '@klntsky' },
  { id: 99, user: 'No username' },
]
const broadcast: Broadcast = { version: 1, id: 'fixture', text: 'Hello', recipients }

it('selects all users by default and splits inclusive ranges without gaps or overlaps', () => {
  expect(selectRecipients(recipients, {})).toEqual(recipients)
  expect([
    ...selectRecipients(recipients, { to: '1' }),
    ...selectRecipients(recipients, { from: '2', to: '2' }),
    ...selectRecipients(recipients, { from: '3' }),
  ]).toEqual(recipients)
  expect(selectRecipients([], {})).toEqual([])
})

it('resolves test usernames case-insensitively to exactly one stored ID', () => {
  expect(selectRecipients(recipients, { test: '@KLNTSKY' })).toEqual([recipients[1]])
  expect(() => selectRecipients(recipients, { test: '@missing' })).toThrow('found 0')
  expect(() => selectRecipients([...recipients, recipients[1]], { test: '@klntsky' })).toThrow(
    'found 2',
  )
})

it.each([
  { from: '0' },
  { from: '-1' },
  { to: '1.5' },
  { from: 'NaN' },
  { from: '9007199254740992' },
  { from: '3', to: '2' },
  { to: '4' },
  { from: '4' },
  { test: 'klntsky' },
  { test: '@klntsky', from: '1' },
  { test: '@klntsky', to: '2' },
])('rejects invalid or conflicting selection %j', selection => {
  expect(() => selectRecipients(recipients, selection)).toThrow()
})

it('validates saved recipients, text, and embedded images before submission', () => {
  expect(validateBroadcast(JSON.parse(JSON.stringify(broadcast)))).toEqual(broadcast)
  const activityOrder = [
    { ...recipients[1], interactions: 20 },
    { ...recipients[0], interactions: 10 },
  ]
  expect(validateBroadcast({ ...broadcast, recipients: activityOrder }).recipients).toEqual(
    activityOrder,
  )
  expect(selectRecipients(activityOrder, { to: '1' })).toEqual([activityOrder[0]])
  expect(() =>
    validateBroadcast({ ...broadcast, recipients: [recipients[0], recipients[0]] }),
  ).toThrow()
  expect(() => validateBroadcast({ ...broadcast, text: '' })).toThrow('empty')
  expect(() => validateBroadcast({ ...broadcast, text: 'a'.repeat(4097) })).toThrow('4096')
  const image = { filename: 'image.jpg', base64: Buffer.from('photo').toString('base64') }
  expect(validateBroadcast({ ...broadcast, text: '', image }).image).toEqual(image)
  expect(() => validateBroadcast({ ...broadcast, image, text: 'a'.repeat(1025) })).toThrow('1024')
  expect(() => validateBroadcast({ ...broadcast, image: { ...image, base64: 'bad!' } })).toThrow(
    'image',
  )
})

it.each([-1, 1.5, NaN, Infinity, '20'])('rejects an invalid interaction count %s', interactions => {
  expect(() =>
    validateBroadcast({ ...broadcast, recipients: [{ ...recipients[0], interactions }] }),
  ).toThrow('interaction counts')
})
