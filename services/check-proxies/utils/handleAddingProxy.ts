import { selectExistedProxy, insertProxies } from '../../../utils/mysql-queries'
import { checkProxy } from '.'
import { getDbConnection } from '../../../utils'
import type { Logger } from 'winston'
import type { z } from 'zod'
import type { proxyMessageSchema } from '../../../schemas/backendQueues'

export const handleAddingProxy = async (
  proxy: z.infer<typeof proxyMessageSchema>['proxy'],
  ipWithoutProxy: string,
  logger: Logger,
) => {
  const db = await getDbConnection()
  let exists: boolean
  try {
    const found = await selectExistedProxy(db, proxy.address, proxy.protocol)
    exists = found.length !== 0
  } finally {
    await db.close()
  }
  if (!exists) {
    const result = await checkProxy(proxy, ipWithoutProxy, logger)
    const insertDb = await getDbConnection()
    try {
      await insertProxies(insertDb, [
        {
          address: proxy.address,
          protocol: proxy.protocol,
          availability: Number(result.availability),
          anonymity: result.anonymity,
          speed: result.speed,
          lastActivityDatetime: result.lastCheckDatetime,
          lastCheckDatetime: result.lastCheckDatetime,
        },
      ])
    } finally {
      await insertDb.close()
    }
  }
}
