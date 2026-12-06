import type { Channel, Message } from 'amqplib'
import { z } from 'zod'
import { parseJson } from '../../schemas/json'

export function parseQueueMessage<T>(
  schema: z.ZodType<T>,
  message: Message,
  channel: Pick<Channel, 'nack'>,
  logger: { warn(message: string): unknown } = console,
): T | undefined {
  try {
    return parseJson(schema, message.content.toString())
  } catch (error) {
    if (!(error instanceof SyntaxError) && !(error instanceof z.ZodError)) throw error
    channel.nack(message, false, false)
    logger.warn(`Dropping malformed queue message: ${error.message}`)
    return undefined
  }
}
