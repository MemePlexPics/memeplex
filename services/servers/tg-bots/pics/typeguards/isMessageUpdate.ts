import type { Update } from 'telegraf/typings/core/types/typegram'

export const isMessageUpdate = (update: Update): update is Update.MessageUpdate => {
  return 'message' in update
}
