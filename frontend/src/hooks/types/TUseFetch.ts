type TData<GData> =
  | {
      data: GData | null
      error: null
      status: number | null
      state: 'success'
    }
  | {
      data: null
      error: null
      status: null
      state: 'loading'
    }
  | {
      data: null
      error: Error
      status: number | null
      state: 'error'
    }
  | {
      data: null
      error: null
      status: null
      state: 'idle'
    }

export type TUseFetch<GData> = TData<GData> & {
  isLoading: boolean
  isLoaded: boolean
  isError: boolean
}
