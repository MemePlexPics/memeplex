import { useEffect, useState } from 'react'
import { z } from 'zod'

import { parseJsonResponse } from '../../../schemas/json'

import { TUseFetch } from './types'

export const useFetch = <Data>(
  schema: z.ZodType<Data>,
  urlCb: () => URL | RequestInfo | undefined,
  options?: {
    method?: 'GET' | 'POST'
    body?: unknown
    deps?: unknown[]
    getCached?: () => NoInfer<Data> | null
  },
): TUseFetch<Data> => {
  const [result, setResult] = useState<TUseFetch<Data>>({
    state: 'idle',
    data: null,
    error: null,
    status: null,
    isLoaded: false,
    isLoading: false,
    isError: false,
  })

  useEffect(() => {
    const abortController = new AbortController()

    const fetchData = async () => {
      const url = urlCb()
      if (!url) return
      let status: number | null = null
      setResult({
        state: 'loading',
        data: null,
        error: null,
        status: null,
        isLoaded: false,
        isLoading: true,
        isError: false,
      })
      try {
        const cached = options?.getCached?.()
        let data: Data | null
        if (cached !== null && cached !== undefined) {
          data = cached
        } else {
          const responseOptions: RequestInit = {
            signal: abortController.signal,
            method: options?.method || 'GET',
          }
          if (options?.method === 'POST') {
            responseOptions.body = options.body ? JSON.stringify(options.body) : undefined
            responseOptions.headers = {
              'Content-Type': 'application/json',
            }
          }
          const response = await fetch(url, responseOptions)
          status = response.status
          if (!response.ok) throw new Error("Network response wasn't ok")
          data = response.status === 204 ? null : await parseJsonResponse(schema, response)
        }
        if (abortController.signal.aborted) return
        setResult({
          state: 'success',
          data,
          error: null,
          status,
          isLoaded: true,
          isLoading: false,
          isError: false,
        })
      } catch (error) {
        if (abortController.signal.aborted) return
        setResult({
          state: 'error',
          data: null,
          error: error instanceof Error ? error : new Error(String(error)),
          status,
          isLoaded: false,
          isLoading: false,
          isError: true,
        })
      }
    }

    void fetchData()

    return () => {
      abortController.abort()
    }
  }, options?.deps)

  return result
}
