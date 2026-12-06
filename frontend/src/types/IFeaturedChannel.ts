import { z } from 'zod'
import { featuredChannelSchema } from '../../../schemas/web'

export type IFeaturedChannel = z.infer<typeof featuredChannelSchema>
