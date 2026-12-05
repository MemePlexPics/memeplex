import { mysqlTable, index, int, varchar } from 'drizzle-orm/mysql-core'

export const webActions = mysqlTable(
  'web_actions',
  {
    id: int('id').autoincrement().primaryKey(),
    query: varchar('query', { length: 255 }),
    page: varchar('page', { length: 128 }),
    country: varchar('country', { length: 2 }),
    status: int('status').notNull(),
    timestamp: int('timestamp').notNull(),
  },
  table => ({
    timestamp: index('timestamp').on(table.timestamp),
  }),
)
