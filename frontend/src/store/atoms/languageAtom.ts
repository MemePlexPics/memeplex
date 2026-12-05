import { atomWithStorage } from 'jotai/utils'
import { z } from 'zod'

import { languageSchema } from '../preferenceSchemas'

const navigatorLanguage = navigator.language ? navigator.language.split('-')[0] : undefined
const defaultValue = navigatorLanguage === 'ru' ? 'ru' : 'en'

export const languageAtom = atomWithStorage<z.infer<typeof languageSchema>>(
  'language',
  defaultValue,
  {
    getItem: (key, initialValue) => {
      const stored = languageSchema.safeParse(localStorage.getItem(key))
      return stored.success ? stored.data : initialValue
    },
    setItem: (key, newValue) => localStorage.setItem(key, newValue),
    removeItem: key => localStorage.removeItem(key),
  },
  { getOnInit: true },
)
