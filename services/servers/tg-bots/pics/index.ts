import process from 'process'
import 'dotenv/config'
import { init } from './utils'
import { getElasticClient } from '../../../../utils'
import { getTranslation } from './i18n'
import { getLogger } from '../utils'
import { getBotCommandRegistrations } from './utils/adminCommands'

const start = async () => {
  const logger = getLogger('tg-bot')
  const elastic = await getElasticClient()
  const bot = await init(
    process.env.TELEGRAM_BOT_TOKEN,
    {
      telegram: {
        webhookReply: false,
      },
    },
    logger,
  )

  bot.launch({
    webhook: {
      domain: process.env.MEMEPLEX_WEBSITE_DOMAIN,
      path: '/' + process.env.TELEGRAM_BOT_WEBHOOK_PATH,
      port: 3082,
    },
  })

  for (const language of ['', 'en', 'ru'] as const) {
    const t = getTranslation(language)
    for (const registration of getBotCommandRegistrations(t, language)) {
      await bot.telegram.setMyCommands(registration.commands, registration.options)
    }
    await bot.telegram.setMyDescription(t.profile.description(), language)
    await bot.telegram.setMyShortDescription(t.profile.shortDescription(), language)
  }
  logger.info({ info: 'Telegram bot started' })

  process.once('SIGINT', async () => {
    await elastic.close()
    bot.stop('SIGINT')
  })
  process.once('SIGTERM', async () => {
    await elastic.close()
    bot.stop('SIGTERM')
  })
}

start()
