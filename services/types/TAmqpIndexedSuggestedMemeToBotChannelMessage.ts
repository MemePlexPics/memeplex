import type { z } from 'zod'
import type { indexedSuggestionMessageSchema } from '../../schemas/backendQueues'

export type TAmqpIndexedSuggestedMemeToBotChannelMessage = z.infer<typeof indexedSuggestionMessageSchema>
