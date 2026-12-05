import { z } from 'zod'
import { memeSchema } from '../../../schemas/web'

export type IMeme = z.infer<typeof memeSchema>
