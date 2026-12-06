import type { z } from 'zod'
import type { imageFileMessageSchema } from '../../schemas/backendQueues'

export type TAmqpImageFileChannelMessage = z.infer<typeof imageFileMessageSchema>
