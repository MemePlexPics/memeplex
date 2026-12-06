import { drizzle } from 'drizzle-orm/mysql2'
import { getMysqlClient } from '.'
import type { TDbConnection } from './types'

// TODO: use 'using'?
export const getDbConnection = async (): Promise<TDbConnection> => {
  const mysql = await getMysqlClient()
  const db = drizzle(mysql)
  return Object.assign(db, { close: () => mysql.end() })
}
