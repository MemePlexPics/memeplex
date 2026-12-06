import process from 'process'
import 'dotenv/config'
import { telegramFileResponseSchema } from '../../../schemas/backendResponses'
import { parseJsonResponse } from '../../../schemas/json'

export const getTelegramFileInfo = async (file_id: string) => {
  const url = `https://api.telegram.org/bot${process.env.TELEGRAM_BOT_TOKEN}/getFile?file_id=${file_id}`
  const fileInfo = await fetch(url)
  return parseJsonResponse(telegramFileResponseSchema, fileInfo)
}
