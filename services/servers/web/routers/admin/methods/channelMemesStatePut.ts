import { setChannelMemesState } from '../../../../utils'
import { setLogAction } from '../utils'
import type { TRequestHandler } from '../types'
import { channelStateBodySchema } from '../../../../../../schemas/backendRequests'

export const channelMemesStatePut: TRequestHandler = async (req, res) => {
  const parsed = channelStateBodySchema.safeParse(req.body)
  if (!parsed.success) return res.status(500).send()
  const { channel, state } = parsed.data
  const client = req.app.get('elasticClient')
  await setChannelMemesState(client, channel, state)
  const emoji = {
    0: '👁‍',
    1: '🫣',
  }
  setLogAction(res, `${emoji[state]} ${channel}`)
  return res.send()
}
