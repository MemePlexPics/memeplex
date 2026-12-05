import { getDbConnection } from '../../../../../../utils'
import { updateChannelAvailability } from '../../../../../../utils/mysql-queries'
import { setLogAction } from '../utils'
import type { TRequestHandler } from '../types'
import { channelBodySchema } from '../../../../../../schemas/backendRequests'

export const channelDelete: TRequestHandler = async (req, res) => {
  const parsed = channelBodySchema.safeParse(req.body)
  if (!parsed.success) return res.status(500).send()
  const { channel } = parsed.data
  const db = await getDbConnection()
  await updateChannelAvailability(db, {
    name: channel,
    status: 'DISABLED',
  })
  await db.close()
  setLogAction(res, `🗑 ${channel}`)
  return res.send()
}
