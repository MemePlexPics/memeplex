import type { z } from 'zod'
import type { nlpMessageSchema } from '../../schemas/backendQueues'

export type TAmqpNLPToPublisherChannelMessage = z.infer<typeof nlpMessageSchema>
