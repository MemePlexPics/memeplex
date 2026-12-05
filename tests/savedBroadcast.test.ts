import { mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { openSavedBroadcast } from '../utils/savedBroadcast'
import { remainingRecipients, selectRecipients, validateBroadcast } from '../utils/broadcaster'
import type { Broadcast } from '../utils/broadcaster'

jest.setTimeout(30_000)

let directory: string
let path: string
const recipients = [
  { id: 10, user: '@first' },
  { id: 25, user: '@test' },
  { id: 99, user: '@admin' },
]
const fixture: Broadcast = { version: 1, id: 'saved-fixture', text: 'Post', recipients }

beforeEach(async () => {
  directory = await mkdtemp(join('/dev/shm', 'memeplex-saved-broadcast-'))
  path = join(directory, 'broadcast.json')
  await writeFile(path, JSON.stringify(fixture))
})

afterEach(async () => {
  await rm(directory, { recursive: true, force: true })
})

it('persists successful deliveries and excludes them after reopening the broadcast', async () => {
  const saved = await openSavedBroadcast(path)
  try {
    await saved.beforeSend(recipients[0])
    expect(JSON.parse(await readFile(path, 'utf8')).pendingUserIds).toEqual([10])
    await saved.afterSend(recipients[0])
    const persisted = JSON.parse(await readFile(path, 'utf8'))
    expect(persisted.notifiedUserIds).toEqual([10])
    expect(persisted.pendingUserIds).toEqual([])
    await expect(saved.beforeSend(recipients[0])).rejects.toThrow('already received')
  } finally {
    await saved.close()
  }
  const resumed = await openSavedBroadcast(path)
  try {
    expect(remainingRecipients(resumed.broadcast, recipients)).toEqual(recipients.slice(1))
  } finally {
    await resumed.close()
  }
})

it('preserves activity ranking, ranges, and delivery history when resumed', async () => {
  const ranked = [
    { ...recipients[2], interactions: 100 },
    { ...recipients[0], interactions: 20 },
    { ...recipients[1], interactions: 0 },
  ]
  await writeFile(path, JSON.stringify({ ...fixture, recipients: ranked }))
  const saved = await openSavedBroadcast(path)
  try {
    await saved.beforeSend(ranked[0])
    await saved.afterSend(ranked[0])
  } finally {
    await saved.close()
  }
  const resumed = await openSavedBroadcast(path)
  try {
    expect(resumed.broadcast.recipients).toEqual(ranked)
    expect(selectRecipients(resumed.broadcast.recipients, { from: '2', to: '3' })).toEqual(
      ranked.slice(1),
    )
    expect(remainingRecipients(resumed.broadcast, resumed.broadcast.recipients)).toEqual(
      ranked.slice(1),
    )
  } finally {
    await resumed.close()
  }
})

it('excludes an interrupted or uncertain delivery without claiming confirmed success', async () => {
  const saved = await openSavedBroadcast(path)
  try {
    await saved.beforeSend(recipients[0])
    await saved.afterFailure(recipients[0], new Error('connection reset'))
  } finally {
    await saved.close()
  }
  const resumed = await openSavedBroadcast(path)
  try {
    expect(resumed.broadcast.notifiedUserIds).toEqual([])
    expect(resumed.broadcast.pendingUserIds).toEqual([10])
    expect(remainingRecipients(resumed.broadcast, recipients)).toEqual(recipients.slice(1))
  } finally {
    await resumed.close()
  }
})

it('allows retry after Telegram explicitly rejects a submission', async () => {
  const saved = await openSavedBroadcast(path)
  try {
    await saved.beforeSend(recipients[0])
    await saved.afterFailure(recipients[0], { response: { error_code: 403 } })
    expect(remainingRecipients(saved.broadcast, recipients)).toEqual(recipients)
    await saved.beforeSend(recipients[0])
  } finally {
    await saved.close()
  }
})

it('keeps admin and test exemptions across runs, including pending deliveries', async () => {
  const saved = await openSavedBroadcast(path)
  try {
    saved.broadcast.repeatUserIds = [25, 99]
    await saved.save()
    for (const recipient of recipients) {
      await saved.beforeSend(recipient)
      await saved.afterSend(recipient)
    }
    await saved.beforeSend(recipients[1])
  } finally {
    await saved.close()
  }
  const resumed = await openSavedBroadcast(path)
  try {
    expect(remainingRecipients(resumed.broadcast, recipients)).toEqual(recipients.slice(1))
    await resumed.beforeSend(recipients[1])
    await resumed.afterSend(recipients[1])
    expect(resumed.broadcast.notifiedUserIds).toEqual([10, 25, 99])
  } finally {
    await resumed.close()
  }
})

it('locks simultaneous runs and resolves symbolic links to the same lock', async () => {
  const alias = join(directory, 'alias.json')
  await symlink(path, alias)
  const saved = await openSavedBroadcast(path)
  try {
    await expect(openSavedBroadcast(path)).rejects.toThrow('already locked')
    await expect(openSavedBroadcast(alias)).rejects.toThrow('already locked')
  } finally {
    await saved.close()
  }
  const next = await openSavedBroadcast(alias)
  await next.close()
})

it('permanently excludes skipped users after reopening, including repeat exemptions', async () => {
  const saved = await openSavedBroadcast(path)
  try {
    saved.broadcast.repeatUserIds = [25]
    await saved.afterSkip(recipients[0])
    await saved.afterSkip(recipients[1])
    await saved.afterSkip(recipients[1])
    expect(JSON.parse(await readFile(path, 'utf8')).skippedUserIds).toEqual([10, 25])
    await expect(saved.beforeSend(recipients[1])).rejects.toThrow('permanently skipped')
  } finally {
    await saved.close()
  }
  const resumed = await openSavedBroadcast(path)
  try {
    expect(remainingRecipients(resumed.broadcast, recipients)).toEqual([recipients[2]])
    expect(
      remainingRecipients(resumed.broadcast, selectRecipients(recipients, { test: '@test' })),
    ).toEqual([])
    expect(
      remainingRecipients(resumed.broadcast, selectRecipients(recipients, { from: '1', to: '2' })),
    ).toEqual([])
  } finally {
    await resumed.close()
  }
})

it('imports old skip decisions without overwriting existing delivery history', async () => {
  await writeFile(
    path,
    JSON.stringify({ ...fixture, notifiedUserIds: [99], pendingUserIds: [], repeatUserIds: [25] }),
  )
  const customLog = join(directory, 'custom.jsonl')
  await writeFile(
    customLog,
    [
      { broadcastId: fixture.id, userId: 25, event: 'skipped' },
      { broadcastId: 'another-broadcast', userId: 10, event: 'skipped' },
    ]
      .map(record => JSON.stringify(record))
      .join('\n'),
  )
  const saved = await openSavedBroadcast(path, customLog)
  try {
    expect(saved.broadcast.skippedUserIds).toEqual([25])
    expect(saved.broadcast.notifiedUserIds).toEqual([99])
    expect(remainingRecipients(saved.broadcast, recipients)).toEqual([recipients[0]])
    await saved.save()
  } finally {
    await saved.close()
  }
  const resumed = await openSavedBroadcast(path)
  try {
    expect(resumed.broadcast.skippedUserIds).toEqual([25])
  } finally {
    await resumed.close()
  }
})

it('imports previous delivery logs when upgrading a broadcast without history', async () => {
  await writeFile(
    path + '.jsonl',
    [
      { broadcastId: fixture.id, userId: 10, event: 'attempt' },
      { broadcastId: fixture.id, userId: 10, event: 'sent' },
      { broadcastId: fixture.id, userId: 25, event: 'attempt' },
      { broadcastId: 'another-broadcast', userId: 99, event: 'sent' },
    ]
      .map(record => JSON.stringify(record))
      .join('\n'),
  )
  const saved = await openSavedBroadcast(path)
  try {
    expect(saved.broadcast.notifiedUserIds).toEqual([10])
    expect(saved.broadcast.pendingUserIds).toEqual([25])
    expect(remainingRecipients(saved.broadcast, recipients)).toEqual([recipients[2]])
    await saved.save()
  } finally {
    await saved.close()
  }
})

it('releases the lock if the saved JSON is invalid', async () => {
  await writeFile(path, 'invalid json')
  await expect(openSavedBroadcast(path)).rejects.toThrow()
  await writeFile(path, JSON.stringify(fixture))
  const saved = await openSavedBroadcast(path)
  await saved.close()
})

it.each([
  { notifiedUserIds: [10, 10] },
  { pendingUserIds: [123] },
  { repeatUserIds: ['25'] },
  { notifiedUserIds: 'invalid' },
  { skippedUserIds: [10, 10] },
  { skippedUserIds: [123] },
])('rejects invalid delivery history %j', history => {
  expect(() => validateBroadcast({ ...fixture, ...history })).toThrow('Invalid')
})

it.each([
  { ...fixture, recipients: [{ id: '10', user: '@first' }] },
  { ...fixture, pendingUserIds: null },
  { ...fixture, skippedUserIds: [10, '25'] },
])('rejects malformed persisted state without rewriting history or retaining a lock', async value => {
  const contents = JSON.stringify(value)
  await writeFile(path, contents)
  await expect(openSavedBroadcast(path)).rejects.toThrow()
  expect(await readFile(path, 'utf8')).toBe(contents)
  await writeFile(path, JSON.stringify(fixture))
  const saved = await openSavedBroadcast(path)
  await saved.close()
})

it.each([
  { broadcastId: fixture.id, userId: '10', event: 'sent' },
  { broadcastId: fixture.id, userId: 10, event: 'unknown' },
  { broadcastId: fixture.id, userId: 10 },
])('rejects malformed migration records instead of resending uncertain deliveries', async record => {
  await writeFile(`${path}.jsonl`, JSON.stringify(record))
  await expect(openSavedBroadcast(path)).rejects.toThrow()
  expect(await readFile(path, 'utf8')).toBe(JSON.stringify(fixture))
  await writeFile(`${path}.jsonl`, JSON.stringify({
    broadcastId: fixture.id,
    userId: 10,
    event: 'attempt',
  }))
  const saved = await openSavedBroadcast(path)
  try {
    expect(remainingRecipients(saved.broadcast, recipients)).toEqual(recipients.slice(1))
  } finally {
    await saved.close()
  }
})
