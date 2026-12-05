import { getDbConnection } from '../../../../../../utils'
import { removeFeaturedChannel } from '../../../../../../utils/mysql-queries'
import { setLogAction } from '../utils'
import type { TRequestHandler } from '../types'
import { usernameBodySchema } from '../../../../../../schemas/backendRequests'

export const featuredChannelDelete: TRequestHandler = async (req, res) => {
  const parsed = usernameBodySchema.safeParse(req.body)
  if (!parsed.success) return res.status(500).send()
  const { username } = parsed.data
  const db = await getDbConnection()
  await removeFeaturedChannel(db, username)
  await db.close()
  setLogAction(res, `🗑 Deleted @${username}`)
  return res.send()
}
