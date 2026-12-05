import type { CallbackQuery } from 'telegraf/typings/core/types/typegram'

export const isDataQuery = (query: CallbackQuery): query is CallbackQuery.DataQuery => {
  return 'data' in query
}
