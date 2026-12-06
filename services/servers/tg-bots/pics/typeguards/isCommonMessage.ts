import type { InaccessibleMessage } from '@telegraf/types'
import type { Message } from 'telegraf/typings/core/types/typegram'

export const isCommonMessage = (
  message: Message | InaccessibleMessage | undefined,
): message is Message.CommonMessage => {
  return message !== undefined && 'reply_markup' in message
}
