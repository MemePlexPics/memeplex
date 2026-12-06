import type { Logger } from 'winston'
import type { proxies } from '../db/schema'
import { getDbConnection } from '../utils'
import type { TDbConnection } from '../utils/types'
import { checkProxy } from '../services/check-proxies/utils/checkProxy'
import { checkProxyArray } from '../services/check-proxies/utils/checkProxyArray'
import { handleAddingProxy } from '../services/check-proxies/utils/handleAddingProxy'
import { maintaneProxies } from '../services/check-proxies/utils/maintaneProxies'

jest.mock('../utils', () => ({ getDbConnection: jest.fn() }))
jest.mock('../services/check-proxies/utils/checkProxy', () => ({ checkProxy: jest.fn() }))
jest.mock('../utils/mysql-queries', () => ({
  ...jest.requireActual('../utils/mysql-queries/selectExistedProxy'),
  ...jest.requireActual('../utils/mysql-queries/updateProxy'),
  ...jest.requireActual('../utils/mysql-queries/insertProxies'),
}))

type ProxyRow = typeof proxies.$inferSelect
type ProxyWrite = typeof proxies.$inferInsert
type ProxyUpdate = Partial<ProxyWrite> & Pick<ProxyWrite, 'address' | 'protocol'>

const key = (proxy: Pick<ProxyWrite, 'address' | 'protocol'>) =>
  `${proxy.protocol}://${proxy.address}`
const row = (id: number, availability = 1): ProxyRow => ({
  id,
  address: `192.0.2.${id}:1080`,
  protocol: 'socks5',
  availability,
  anonymity: 'anonymous',
  ocrKey: null,
  speed: 200,
  lastActivityDatetime: '2026-12-01 00:00:00',
  lastCheckDatetime: '2026-12-01 00:00:00',
})
const result = {
  availability: true,
  anonymity: 'elite' as const,
  speed: 321,
  lastCheckDatetime: '2026-12-06 12:00:00',
}
const logger = {} as Logger
const ownIp = '198.51.100.1'

class FakeDatabase {
  now = 0
  active = new Set<object>()
  records = new Map<string, ProxyWrite>()
  reads: (ProxyRow[] | Error)[] = []
  writeFailure: Error | undefined

  connect() {
    let lastUsed = this.now
    let closed = false
    const touch = () => {
      if (closed || this.now - lastUsed > 65_000) throw new Error('connection closed')
      lastUsed = this.now
    }
    const query = {
      from: () => query,
      where: () => query,
      orderBy: () => query,
      limit: async () => {
        touch()
        const rows = this.reads.shift()
        if (rows === undefined) throw new Error('unexpected read')
        if (rows instanceof Error) throw rows
        return rows
      },
    }
    const connection = {
      select: () => query,
      update: () => ({
        set: (values: ProxyUpdate) => ({
          where: async () => {
            touch()
            if (this.writeFailure) throw this.writeFailure
            const previous = this.records.get(key(values))
            if (!previous) throw new Error('missing update target')
            this.records.set(key(values), { ...previous, ...values })
          },
        }),
      }),
      insert: () => ({
        values: async (values: ProxyWrite[]) => {
          touch()
          if (this.writeFailure) throw this.writeFailure
          for (const value of values) {
            if (this.records.has(key(value))) throw new Error('duplicate proxy')
            this.records.set(key(value), { ...value })
          }
        },
      }),
      close: async () => {
        closed = true
        this.active.delete(connection)
      },
    }
    this.active.add(connection)
    return connection
  }
}

let database: FakeDatabase
let heldDuringProbe: number[]

beforeEach(() => {
  jest.clearAllMocks()
  database = new FakeDatabase()
  heldDuringProbe = []
  jest.mocked(getDbConnection).mockImplementation(
    async () => database.connect() as unknown as TDbConnection,
  )
  jest.mocked(checkProxy).mockImplementation(async () => {
    heldDuringProbe.push(database.active.size)
    database.now += 83_000
    heldDuringProbe.push(database.active.size)
    return result
  })
})

it('persists both maintenance candidates after probes outlast the database idle lifetime', async () => {
  const active = row(1)
  const inactive = row(2, 0)
  database.records.set(key(active), active)
  database.records.set(key(inactive), inactive)
  database.reads.push([active], [inactive])

  await maintaneProxies(ownIp, logger)

  for (const proxy of [active, inactive]) {
    expect(database.records.get(key(proxy))).toEqual({
      ...proxy,
      ...result,
      availability: 1,
    })
  }
  expect(heldDuringProbe).toEqual([0, 0, 0, 0])
  expect(database.active.size).toBe(0)
})

it('inserts a new proxy after its probe outlasts the lookup connection lifetime', async () => {
  const proxy = row(1)
  database.reads.push([])

  await handleAddingProxy(proxy, ownIp, logger)

  expect(database.records.get(key(proxy))).toEqual({
    address: proxy.address,
    protocol: proxy.protocol,
    ...result,
    availability: 1,
    lastActivityDatetime: result.lastCheckDatetime,
  })
  expect(heldDuringProbe).toEqual([0, 0])
  expect(database.active.size).toBe(0)
})

it('leaves an existing proxy unchanged without probing or retaining its lookup connection', async () => {
  const proxy = row(1)
  database.records.set(key(proxy), proxy)
  database.reads.push([proxy])

  await handleAddingProxy(proxy, ownIp, logger)

  expect(database.records.get(key(proxy))).toEqual(proxy)
  expect(checkProxy).not.toHaveBeenCalled()
  expect(database.active.size).toBe(0)
})

it.each([0, 1])('releases the maintenance connection when candidate query %i fails', async failedQuery => {
  const proxy = row(1)
  const failure = new Error('candidate read failed')
  database.records.set(key(proxy), proxy)
  if (failedQuery === 1) database.reads.push([proxy])
  database.reads.push(failure)

  await expect(maintaneProxies(ownIp, logger)).rejects.toBe(failure)

  expect(database.active.size).toBe(0)
  expect(database.records.get(key(proxy))).toEqual(proxy)
  expect(checkProxy).not.toHaveBeenCalled()
})

it('releases a failed existence lookup without probing or inserting', async () => {
  const failure = new Error('existence read failed')
  database.reads.push(failure)

  await expect(handleAddingProxy(row(1), ownIp, logger)).rejects.toBe(failure)

  expect(database.active.size).toBe(0)
  expect(database.records.size).toBe(0)
  expect(checkProxy).not.toHaveBeenCalled()
})

it('releases a failed result update and stops before probing the next candidate', async () => {
  const first = row(1)
  const second = row(2)
  const failure = new Error('update failed')
  database.records.set(key(first), first)
  database.records.set(key(second), second)
  database.writeFailure = failure

  await expect(checkProxyArray([first, second], ownIp, logger)).rejects.toBe(failure)

  expect(database.active.size).toBe(0)
  expect([...database.records.values()]).toEqual([first, second])
  expect(checkProxy).toHaveBeenCalledTimes(1)
  expect(heldDuringProbe).toEqual([0, 0])
})

it('releases a failed insert without leaving a new proxy behind', async () => {
  const failure = new Error('insert failed')
  database.reads.push([])
  database.writeFailure = failure

  await expect(handleAddingProxy(row(1), ownIp, logger)).rejects.toBe(failure)

  expect(database.active.size).toBe(0)
  expect(database.records.size).toBe(0)
  expect(heldDuringProbe).toEqual([0, 0])
})

it.each(['maintenance', 'addition'])('leaves no connection or persisted changes after a %s probe fails', async operation => {
  const proxy = row(1)
  const failure = new Error('probe failed')
  jest.mocked(checkProxy).mockImplementation(async () => {
    heldDuringProbe.push(database.active.size)
    throw failure
  })
  if (operation === 'maintenance') {
    database.records.set(key(proxy), proxy)
    database.reads.push([proxy], [])
    await expect(maintaneProxies(ownIp, logger)).rejects.toBe(failure)
    expect(database.records.get(key(proxy))).toEqual(proxy)
  } else {
    database.reads.push([])
    await expect(handleAddingProxy(proxy, ownIp, logger)).rejects.toBe(failure)
    expect(database.records.size).toBe(0)
  }
  expect(database.active.size).toBe(0)
  expect(heldDuringProbe).toEqual([0])
})
