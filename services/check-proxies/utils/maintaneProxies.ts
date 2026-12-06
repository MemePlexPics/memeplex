import type { Logger } from 'winston'
import { checkProxyArray } from '.'
import { getDbConnection } from '../../../utils'
import { proxies } from '../../../db/schema'
import { and, desc, eq, ne, sql } from 'drizzle-orm'

export const maintaneProxies = async (
  ipWithoutProxy: string,
  logger: Logger,
) => {
  const db = await getDbConnection()
  let proxiesToCheck: (typeof proxies.$inferSelect)[]
  try {
    const proxiesForRecheck = await db
      .select()
      .from(proxies)
      .where(
        and(
          ne(proxies.anonymity, 'transparent'),
          eq(proxies.availability, 1),
          sql`${proxies.lastCheckDatetime} <= DATE_SUB(NOW(), INTERVAL 1 HOUR)`,
        ),
      )
      .orderBy(
        proxies.lastCheckDatetime,
        desc(proxies.ocrKey),
        desc(proxies.lastActivityDatetime),
        proxies.speed,
      )
      .limit(1)
    const proxiesForResurrection = await db
      .select()
      .from(proxies)
      .where(and(ne(proxies.anonymity, 'transparent'), eq(proxies.availability, 0)))
      .orderBy(
        proxies.lastCheckDatetime,
        desc(proxies.ocrKey),
        desc(proxies.lastActivityDatetime),
        proxies.speed,
      )
      .limit(1)
    proxiesToCheck = [...proxiesForRecheck, ...proxiesForResurrection]
  } finally {
    await db.close()
  }
  await checkProxyArray(proxiesToCheck, ipWithoutProxy, logger)
}
