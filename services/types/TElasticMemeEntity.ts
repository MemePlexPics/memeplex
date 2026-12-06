import type { z } from 'zod'
import type { memeEntitySchema } from '../../schemas/backendQueues'

export type TElasticMemeEntity = Pick<
  z.infer<typeof memeEntitySchema>,
  'fileName' | 'channelName' | 'messageId' | 'eng'
>
