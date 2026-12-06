import { setMemeState } from '../../../../utils'
import { setLogAction } from '../utils'
import type { TRequestHandler } from '../types'
import { memeStateBodySchema } from '../../../../../../schemas/backendRequests'

export const memeStatePut: TRequestHandler = async (req, res) => {
  const parsed = memeStateBodySchema.safeParse(req.body)
  if (!parsed.success) return res.status(500).send()
  const { id, state } = parsed.data
  const client = req.app.get('elasticClient')
  await setMemeState(client, id, state)
  const emoji = {
    0: '👁‍',
    1: '🫣',
  }
  setLogAction(res, `${emoji[state]} ${id}`)
  return res.send()
}
