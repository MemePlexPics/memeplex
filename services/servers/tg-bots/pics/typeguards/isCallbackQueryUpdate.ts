import type { Update } from 'telegraf/typings/core/types/typegram'

export const isCallbackQueryUpdate = (update: Update): update is Update.CallbackQueryUpdate => {
  return 'callback_query' in update
}
