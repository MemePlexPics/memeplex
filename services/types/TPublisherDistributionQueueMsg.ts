import type { z } from 'zod'
import type { distributionMessageSchema } from '../../schemas/backendQueues'

export type TPublisherDistributionQueueMsg = z.infer<typeof distributionMessageSchema>
