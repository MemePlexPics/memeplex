import type { RequestHandler } from 'express'
import type { webActions } from '../../../db/schema'

type WebAction = Omit<typeof webActions.$inferInsert, 'id' | 'timestamp'>

const stringValue = (value: unknown, maxLength: number) =>
  typeof value === 'string' ? value.slice(0, maxLength) : null

export const createWebActionLogger =
  (write: (action: WebAction) => Promise<unknown>, onError: () => void) =>
    (action: WebAction['action']): RequestHandler =>
      (req, res, next) => {
        res.once('finish', () => {
          const country = req.get('CF-IPCountry')?.toUpperCase()
          void write({
            action,
            query: stringValue(req.query.query ?? req.query.filter ?? req.body?.channel, 255),
            page: stringValue(req.query.page, 128),
            memeId: stringValue(req.query.id, 32),
            country: country && /^[A-Z]{2}$/.test(country) && country !== 'XX' ? country : null,
            status: res.statusCode,
          }).catch(onError)
        })
        next()
      }
