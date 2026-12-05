import { useAtom, useAtomValue } from 'jotai'
import { useEffect } from 'react'
import { useSearchParams } from 'react-router-dom'

import { parseJsonResponse } from '../../../../../schemas/json'
import { searchPreferencesSchema } from '../../../../../schemas/web'
import { shouldDefaultToEnglishOnly } from '../../../../../utils/englishOnlyPreference'
import { languageAtom } from '../../../store/atoms'
import {
  englishOnlyDefaultAtom,
  englishOnlyOverrideAtom,
} from '../../../store/atoms/englishOnlyAtom'
import { getUrl } from '../../../utils'

const searchPreferencesTimeout = 3_000

export const useEnglishOnly = () => {
  const language = useAtomValue(languageAtom)
  const [savedOverride, setSavedOverride] = useAtom(englishOnlyOverrideAtom)
  const [automatic, setAutomatic] = useAtom(englishOnlyDefaultAtom)
  const [searchParams, setSearchParams] = useSearchParams()
  const urlValue = searchParams.get('englishOnly')
  const urlOverride = urlValue === 'true' ? true : urlValue === 'false' ? false : null
  const override = urlOverride ?? savedOverride
  const savedLanguage = localStorage.getItem('language')
  const languages = [
    ...(navigator.languages.length ? navigator.languages : [navigator.language]),
    ...(savedLanguage === 'ru' || savedLanguage === 'en' ? [language] : []),
  ]
  const languageKey = languages.join(',')
  const localDefault = shouldDefaultToEnglishOnly(undefined, languages)
  const automaticReady = automatic?.languages === languageKey

  useEffect(() => {
    if (urlOverride !== null) setSavedOverride(urlOverride)
  }, [urlOverride, setSavedOverride])

  useEffect(() => {
    if (override !== null || automaticReady) return
    const controller = new AbortController()
    let active = true
    const finish = (englishOnly: boolean) => {
      if (!active) return
      active = false
      clearTimeout(timer)
      setAutomatic({ languages: languageKey, englishOnly })
    }
    const timer = setTimeout(() => {
      finish(localDefault)
      controller.abort()
    }, searchPreferencesTimeout)

    const load = async () => {
      try {
        const response = await fetch(getUrl('/searchPreferences', { languages: languageKey }), {
          signal: controller.signal,
        })
        if (!response.ok) throw new Error('Search preferences unavailable')
        const result = await parseJsonResponse(searchPreferencesSchema, response)
        finish(result.englishOnly)
      } catch {
        finish(localDefault)
      }
    }
    void load()
    return () => {
      active = false
      clearTimeout(timer)
      controller.abort()
    }
  }, [override, automaticReady, languageKey, localDefault, setAutomatic])

  const setEnglishOnly = (englishOnly: boolean) => {
    setSavedOverride(englishOnly)
    setSearchParams(previous => {
      const next = new URLSearchParams(previous)
      next.set('englishOnly', String(englishOnly))
      return next
    })
  }

  return {
    englishOnly: override ?? (automaticReady ? automatic.englishOnly : localDefault),
    ready: override !== null || automaticReady,
    setEnglishOnly,
  }
}
