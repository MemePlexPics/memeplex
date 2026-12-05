import type { z } from 'zod'
import type { memeEntitySchema } from '../../schemas/backendQueues'

export type TMemeEntity = z.infer<typeof memeEntitySchema>
