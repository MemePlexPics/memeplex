import { getDbConnection } from '../../../../../../utils'
import { updateBlackList } from '../../../../../../utils/mysql-queries'
import type { TRequestHandler } from '../types'
import { setLogAction } from '../utils'
import { blacklistBodySchema } from '../../../../../../schemas/backendRequests'

export const blacklistPut: TRequestHandler = async (req, res) => {
  const parsed = blacklistBodySchema.safeParse(req.body)
  if (!parsed.success) return res.status(500).send()
  const { words } = parsed.data
  const db = await getDbConnection()
  await updateBlackList(db, { words })
  await db.close()
  setLogAction(res, words)
  return res.send()
}
