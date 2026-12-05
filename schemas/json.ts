import type { z } from 'zod'

export const parseJson = <T>(schema: z.ZodType<T>, text: string): T =>
  schema.parse(JSON.parse(text))

export const parseJsonResponse = async <T>(
  schema: z.ZodType<T>,
  response: { json(): Promise<unknown> },
): Promise<T> => schema.parse(await response.json())
