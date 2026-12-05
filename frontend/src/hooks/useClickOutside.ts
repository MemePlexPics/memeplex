import { useEventListener } from '.'

export const useClickOutside = (
  ref: React.RefObject<HTMLElement>,
  callback: (event: Event) => void,
): void => {
  useEventListener(
    'click',
    e => {
      if (ref.current === null || (e.target instanceof Node && ref.current.contains(e.target))) return
      callback(e)
    },
    window,
  )
}
