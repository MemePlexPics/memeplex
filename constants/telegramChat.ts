function chatId(value: string | undefined): string | number | undefined {
  return value !== undefined && parseInt(value) ? Number(value) : value
}

export const telegramChat = {
  premoderation: chatId(process.env.TELEGRAM_CHAT_MEME_PREMODERATION),
  memes: chatId(process.env.TELEGRAM_CHAT_MEME_PUBLICATION),
}
