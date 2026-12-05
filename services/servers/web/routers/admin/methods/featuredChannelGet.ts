import { getDbConnection } from '../../../../../../utils'
import { selectFeaturedChannelByUsername } from '../../../../../../utils/mysql-queries'
import { setLogAction } from '../utils'
import type { TRequestHandler } from '../types'
import { usernameBodySchema } from '../../../../../../schemas/backendRequests'

export const featuredChannelGet: TRequestHandler = async (req, res) => {
  const parsed = usernameBodySchema.safeParse(req.body)
  if (!parsed.success) return res.status(500).send()
  const { username } = parsed.data
  const db = await getDbConnection()
  const response = await selectFeaturedChannelByUsername(db, username)
  await db.close()
  setLogAction(res, `👁‍ @${username}`)
  if (response.length === 0) {
    return res.status(204).send()
  }
  return res.send(response)
}
