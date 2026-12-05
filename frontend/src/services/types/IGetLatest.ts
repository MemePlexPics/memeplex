import { z } from 'zod'
import { latestMemesSchema } from '../../../../schemas/web'

export type IGetLatest = z.infer<typeof latestMemesSchema>
