import { useEffect, useRef } from 'react'

export const useEventListener = (
  eventType: keyof GlobalEventHandlersEventMap,
  callback: (event: Event) => void,
  element?: HTMLElement | Window | null,
  options?: boolean | AddEventListenerOptions,
  dependencies?: unknown[],
) => {
  const targetElement = element ?? window
  const callbackRef = useRef(callback)

  useEffect(() => {
    callbackRef.current = callback
  }, [callback])

  useEffect(() => {
    const handler = (event: Event) => callbackRef.current(event)
    targetElement.addEventListener(eventType, handler, options)

    return () => {
      targetElement.removeEventListener(eventType, handler, options)
    }
  }, [eventType, element, options, ...(dependencies ?? [])])
}
