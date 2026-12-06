import type { InlineKeyboardButton } from 'telegraf/typings/core/types/typegram'

export const isCallbackButton = (
  button: InlineKeyboardButton,
): button is InlineKeyboardButton.CallbackButton => {
  return 'callback_data' in button
}
