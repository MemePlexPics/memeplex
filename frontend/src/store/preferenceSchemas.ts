import { z } from 'zod'

export const languageSchema = z.enum(['ru', 'en'])
export const englishOnlyOverrideSchema = z.boolean().nullable()
