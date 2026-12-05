import { getDbConnection } from '../../../../../../utils'
import { upsertFeaturedChannel } from '../../../../../../utils/mysql-queries'
import { setLogAction } from '../utils'
import type { TRequestHandler } from '../types'
import { featuredChannelBodySchema } from '../../../../../../schemas/backendRequests'

export const featuredChannelPost: TRequestHandler = async (req, res) => {
  const parsed = featuredChannelBodySchema.safeParse(req.body)
  if (!parsed.success) return res.status(500).send()
  const { username, title, comment, timestamp } = parsed.data
  const db = await getDbConnection()
  const response = await upsertFeaturedChannel(db, {
    username,
    title,
    comment,
    timestamp,
  })
  await db.close()
  // TODO: test affectedRows
  if (!response) throw new Error(`Featured channel @${username} wasn't added`)
  setLogAction(res, `➕ Added featured channel @${username}`)
  return res.send()
}
