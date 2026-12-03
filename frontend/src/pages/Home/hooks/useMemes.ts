import { useAtom, useAtomValue } from 'jotai'
import { useEffect, useRef, useState } from 'react'

import { useTranslation } from 'react-i18next'

import { ENotificationType } from '../../../components/Notification/constants'
import { useInfinityScroll, useNotification } from '../../../hooks'

import { IGetLatest } from '../../../services/types'
import { memesAtom, memesFilterAtom, pageOptionsAtom } from '../../../store/atoms'
import { memesCacheKeyAtom } from '../../../store/atoms/englishOnlyAtom'
import { getUrl } from '../../../utils'

import { latestUpdateTime } from '../constants'

import { EMemesOperation, pageOptionsDefault } from './constants'

const searchRetryDelay = 2_000

export const useMemes = (query: string, englishOnly: boolean, ready: boolean) => {
  const { t } = useTranslation()
  const setNotification = useNotification()
  const [memes, setMemes] = useAtom(memesAtom)
  const [pageOptions, setPageOptions] = useAtom(pageOptionsAtom)
  const [cacheKey, setCacheKey] = useAtom(memesCacheKeyAtom)
  const memeFilters = useAtomValue(memesFilterAtom)
  const [operation, setOperation] = useState<EMemesOperation>(EMemesOperation.INIT)
  const [request, setRequest] = useState<{
    key: string | null
    state: 'idle' | 'loading' | 'success' | 'error'
  }>({ key: null, state: 'idle' })
  const key = ready ? JSON.stringify([query, englishOnly, memeFilters]) : null
  const previousKey = useRef<string | null>(null)
  const inFlight = useRef(false)

  useEffect(() => {
    const changed = previousKey.current !== key
    previousKey.current = key
    if (key === null || (!changed && operation === EMemesOperation.IDLE)) return

    const cached = cacheKey === key
    if (cached && (changed || operation === EMemesOperation.INIT)) {
      setOperation(EMemesOperation.IDLE)
      return
    }
    const currentOperation = cached ? operation : EMemesOperation.REINIT
    const options = cached ? pageOptions : { ...pageOptionsDefault, query }
    if (
      currentOperation === EMemesOperation.NEXT &&
      (query ? options.currentPage > options.totalPages : options.totalPages <= 1)
    ) {
      setOperation(EMemesOperation.IDLE)
      return
    }

    // Keep request identity, operation and pagination together until completion.
    // A changed filter aborts this entire generation, including delayed retries.
    const controller = new AbortController()
    let retryTimer: number | undefined
    inFlight.current = true
    setRequest({ key, state: 'loading' })
    if (!cached) {
      setMemes([])
      setPageOptions(options)
      setCacheKey(null)
    }
    const params: Record<string, string | number | undefined> = {
      englishOnly: String(englishOnly),
    }
    if (query) {
      params.query = query
      params.page = options.currentPage
    } else {
      if (currentOperation === EMemesOperation.NEXT) params.to = options.from
      if (currentOperation === EMemesOperation.UPDATE) params.from = options.to
      if (memeFilters) params.filters = JSON.stringify(memeFilters)
    }
    const url = getUrl(query ? '/search' : '/getLatest', params)
    const load = async () => {
      try {
        const response = await fetch(url, { signal: controller.signal })
        if (response.status === 503) {
          if (!controller.signal.aborted) {
            retryTimer = window.setTimeout(() => void load(), searchRetryDelay)
          }
          return
        }
        if (!response.ok) throw new Error("Network response wasn't ok")
        const result = (await response.json()) as IGetLatest
        if (controller.signal.aborted) return

        if (currentOperation === EMemesOperation.NEXT) {
          setMemes(previous => [...previous, ...result.result])
        } else if (currentOperation === EMemesOperation.UPDATE) {
          setMemes(previous => [...result.result, ...previous])
        } else {
          setMemes(result.result)
          if (query && result.totalPages > 1) {
            setNotification({
              text: t('notification.memesLeft', { number: result.total }),
              type: ENotificationType.OK,
            })
          }
        }
        setPageOptions({
          ...options,
          total: result.total,
          totalPages:
            currentOperation === EMemesOperation.UPDATE ? options.totalPages : result.totalPages,
          currentPage: query ? options.currentPage + 1 : options.currentPage,
          from:
            result.from !== undefined && (options.from === undefined || result.from < options.from)
              ? result.from
              : options.from,
          to:
            result.to !== undefined && (options.to === undefined || result.to > options.to)
              ? result.to
              : options.to,
        })
        setCacheKey(key)
        setRequest({ key, state: 'success' })
        inFlight.current = false
        setOperation(EMemesOperation.IDLE)
      } catch {
        if (controller.signal.aborted) return
        inFlight.current = false
        setRequest({ key, state: 'error' })
        setOperation(EMemesOperation.IDLE)
      }
    }
    void load()
    return () => {
      inFlight.current = false
      controller.abort()
      clearTimeout(retryTimer)
    }
  }, [key, operation])

  const getLatestUpdate = () => {
    if (ready && !query && !inFlight.current) setOperation(EMemesOperation.UPDATE)
  }

  const getNextPage = () => {
    if (ready && !inFlight.current) setOperation(EMemesOperation.NEXT)
  }

  useEffect(() => {
    if (key === null || query) return
    const interval = setInterval(() => {
      if (document.getElementById('site-content')?.scrollTop === 0) getLatestUpdate()
    }, latestUpdateTime)
    return () => clearInterval(interval)
  }, [key])

  useInfinityScroll(getNextPage, { element: document.getElementById('site-content') })

  const hasCache = key !== null && cacheKey === key
  const currentRequest = key !== null && request.key === key
  return {
    memes: hasCache ? memes : [],
    isLoading: key === null || (currentRequest ? request.state === 'loading' : !hasCache),
    isLoaded: hasCache,
    isError: currentRequest && request.state === 'error',
    getLatestUpdate,
    getNextPage,
  }
}
