import { z } from 'zod'
import { EKeywordAction } from '../services/servers/tg-bots/pics/constants/EKeywordAction'
import { EMemeSuggestionCallback } from '../services/servers/tg-bots/pics/constants/EMemeSuggestionCallback'
import { ELatestAction } from '../services/servers/tg-bots/pics/constants/ELatestAction'

const id = z.string().regex(/^-?\d+$/).transform(Number).pipe(z.number().int())
const action = z.enum(EKeywordAction)
export const suggestionCallbackSchema = z.tuple([z.enum(EMemeSuggestionCallback), id])
export const postCallbackSchema = z.tuple([id, z.string().min(1)])
export const keywordCallbackSchema = z.tuple([action, id, id])
export const topicKeywordCallbackSchema = z.tuple([action, id, id, id])
export const keywordSettingCallbackSchema = z.tuple([action, id])
export const topicKeywordSettingCallbackSchema = z.tuple([action, id, id])
export const latestCallbackSchema = z.tuple([z.enum(ELatestAction)])
