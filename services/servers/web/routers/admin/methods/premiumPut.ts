import { getDbConnection } from '../../../../../../utils'
import {
  selectBotUserByUsername,
  updateTelegrafSessionPremiumUntil,
  upsertBotPremiumUser,
} from '../../../../../../utils/mysql-queries'
import { setLogAction, toBotUsername } from '../utils'
import type { TRequestHandler } from '../types'
import { premiumBodySchema } from '../../../../../../schemas/backendRequests'

export const premiumPut: TRequestHandler = async (req, res) => {
  const parsed = premiumBodySchema.safeParse(req.body)
  if (!parsed.success) return res.status(500).send()
  const { username, untilDate } = parsed.data
  const untilTimestamp = Number(new Date(untilDate)) / 1000
  const db = await getDbConnection()
  const [user] = await selectBotUserByUsername(db, toBotUsername(username))
  if (!user) {
    await db.close()
    return res.status(404).send()
  }
  await upsertBotPremiumUser(db, {
    userId: user.id,
    untilTimestamp,
  })
  await updateTelegrafSessionPremiumUntil(db, user.id, untilTimestamp)
  await db.close()
  setLogAction(res, `✨ Set premium for ${toBotUsername(username)} until ${untilDate}`)
  return res.send()
}
