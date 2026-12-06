import type { InaccessibleMessage } from '@telegraf/types'
import type { Message } from 'telegraf/typings/core/types/typegram'

export const isAccessibleMessage = (message: Message | InaccessibleMessage): message is Message => {
  return message.date !== 0
}
