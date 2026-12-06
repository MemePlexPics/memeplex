import type { z } from 'zod'
import type { channelPostBodySchema } from '../../../schemas/backendRequests'

export type TNewChannel = z.input<typeof channelPostBodySchema>['channel']
