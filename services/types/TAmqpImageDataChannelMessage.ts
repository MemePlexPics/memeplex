import type { z } from 'zod'
import type { imageDataMessageSchema } from '../../schemas/backendQueues'

export type TAmqpImageDataChannelMessage = z.infer<typeof imageDataMessageSchema>
