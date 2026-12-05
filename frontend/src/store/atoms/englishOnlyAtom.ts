import { atom } from 'jotai'
import {
  atomWithStorage,
  createJSONStorage,
  unstable_withStorageValidator,
} from 'jotai/utils'
import { z } from 'zod'

import { englishOnlyOverrideSchema } from '../preferenceSchemas'

export const englishOnlyOverrideAtom = atomWithStorage<z.infer<typeof englishOnlyOverrideSchema>>(
  'englishOnly',
  null,
  unstable_withStorageValidator(
    (value): value is z.infer<typeof englishOnlyOverrideSchema> =>
      englishOnlyOverrideSchema.safeParse(value).success,
  )(createJSONStorage()),
  { getOnInit: true },
)

export const englishOnlyDefaultAtom = atom<{
  languages: string
  englishOnly: boolean
} | null>(null)
