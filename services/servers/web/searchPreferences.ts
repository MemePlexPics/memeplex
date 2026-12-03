import type { RequestHandler } from 'express'
import { shouldDefaultToEnglishOnly } from '../../../utils/englishOnlyPreference'

export const searchPreferences: RequestHandler = (req, res) => {
  const languages = typeof req.query.languages === 'string' ? req.query.languages.split(',') : []
  const englishOnly = shouldDefaultToEnglishOnly(req.get('CF-IPCountry'), [
    ...req.acceptsLanguages(),
    ...languages,
  ])
  res.set('Cache-Control', 'private, no-store')
  res.vary('Accept-Language').vary('CF-IPCountry')
  res.json({ englishOnly })
}
