import { atom } from 'jotai'
import { atomWithStorage } from 'jotai/utils'

export const englishOnlyOverrideAtom = atomWithStorage<boolean | null>(
  'englishOnly',
  null,
  undefined,
  { getOnInit: true },
)

export const englishOnlyDefaultAtom = atom<{
  languages: string
  englishOnly: boolean
} | null>(null)

export const memesCacheKeyAtom = atom<string | null>(null)
