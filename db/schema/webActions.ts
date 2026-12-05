import { mysqlTable, index, int, varchar } from 'drizzle-orm/mysql-core'

export const webActions = mysqlTable(
  'web_actions',
  {
    id: int('id').autoincrement().primaryKey(),
    action: varchar('action', {
      length: 32,
      enum: [
        'search',
        'latest',
        'meme',
        'channels',
        'featured_channels',
        'suggest_channel',
        'channel_suggestions',
        'blacklist',
        'search_preferences',
      ],
    }).notNull(),
    query: varchar('query', { length: 255 }),
    page: varchar('page', { length: 128 }),
    memeId: varchar('meme_id', { length: 32 }),
    country: varchar('country', { length: 2 }),
    status: int('status').notNull(),
    timestamp: int('timestamp').notNull(),
  },
  table => ({
    timestamp: index('timestamp').on(table.timestamp),
  }),
)
