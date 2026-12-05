import { webActions } from '../../db/schema'
import type { TDbConnection } from '../types'

export const insertWebAction = async (
  db: TDbConnection,
  values: Omit<typeof webActions.$inferInsert, 'id' | 'timestamp'>,
) => {
  return await db.insert(webActions).values({
    ...values,
    timestamp: Math.floor(Date.now() / 1000),
  })
}
