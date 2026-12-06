import { getDbConnection } from '../../../../../../utils'
import { OCR_LANGUAGES, TG_API_PARSE_FROM_DATE } from '../../../../../../constants'
import {
  insertChannel,
  selectChannel,
  updateChannelAvailability,
  proceedChannelSuggestion,
} from '../../../../../../utils/mysql-queries'
import { setLogAction } from '../utils'
import type { TRequestHandler } from '../types'
import { channelPostBodySchema } from '../../../../../../schemas/backendRequests'

export const channelPost: TRequestHandler = async (req, res) => {
  const parsed = channelPostBodySchema.safeParse(req.body)
  if (!parsed.success) return res.status(500).send()
  const { name, langs, withText } = parsed.data.channel
  if (langs?.find(language => !OCR_LANGUAGES.includes(language))) {
    return res.status(500).send({
      error: `Languages should be comma separated. Allowed languages: ${OCR_LANGUAGES.join(',')}`,
    })
  }
  const languages = langs || ['eng']
  const db = await getDbConnection()
  const existedChannel = await selectChannel(db, name)
  if (existedChannel) {
    setLogAction(res, `⬆️ Updated the avialability of @${name}`)
    await updateChannelAvailability(db, {
      name,
      status: null,
      withText,
    })
  } else {
    setLogAction(res, `➕ Added @${name}`)
    await insertChannel(db, {
      name,
      withText,
      langs: languages.join(','),
      timestamp: TG_API_PARSE_FROM_DATE,
    })
    await proceedChannelSuggestion(db, name)
  }
  await db.close()
  return res.send()
}
