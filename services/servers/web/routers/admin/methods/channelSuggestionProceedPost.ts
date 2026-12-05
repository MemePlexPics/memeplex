import { getDbConnection } from '../../../../../../utils'
import { proceedChannelSuggestion } from '../../../../../../utils/mysql-queries'
import { setLogAction } from '../utils'
import type { TRequestHandler } from '../types'
import { channelBodySchema } from '../../../../../../schemas/backendRequests'

export const channelSuggestionProceedPost: TRequestHandler = async (req, res) => {
  const parsed = channelBodySchema.safeParse(req.body)
  if (!parsed.success) return res.status(500).send()
  const { channel } = parsed.data
  const db = await getDbConnection()
  await proceedChannelSuggestion(db, channel)
  await db.close()
  setLogAction(res, `@${channel}`)
  return res.send()
}
