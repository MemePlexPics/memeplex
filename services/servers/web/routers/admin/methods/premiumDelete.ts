import { getDbConnection } from '../../../../../../utils'
import {
  deleteBotPremiumUser,
  selectBotUserByUsername,
  updateTelegrafSessionPremiumUntil,
} from '../../../../../../utils/mysql-queries'
import { setLogAction, toBotUsername } from '../utils'
import type { TRequestHandler } from '../types'
import { usernameBodySchema } from '../../../../../../schemas/backendRequests'

export const premiumDelete: TRequestHandler = async (req, res) => {
  const parsed = usernameBodySchema.safeParse(req.body)
  if (!parsed.success) return res.status(500).send()
  const { username } = parsed.data
  const db = await getDbConnection()
  const [user] = await selectBotUserByUsername(db, toBotUsername(username))
  if (!user) {
    await db.close()
    return res.status(404).send()
  }
  await deleteBotPremiumUser(db, user.id)
  await updateTelegrafSessionPremiumUntil(db, user.id, 0)
  await db.close()
  setLogAction(res, `✨ Unset premium for ${toBotUsername(username)}`)
  return res.send()
}
