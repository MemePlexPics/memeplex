import type { Message } from 'telegraf/typings/core/types/typegram'

export const isTextMessage = (message: Message): message is Message.TextMessage => {
  return 'text' in message
}
