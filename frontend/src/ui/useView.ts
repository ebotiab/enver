import { useSearchParams } from 'react-router'

/**
 * Which tab of a screen is open, kept in the URL (`?v=…`) so that it survives a reload, the back
 * button and a shared link. The first option is the default and leaves the URL clean.
 */
export function useView<T extends string>(options: readonly T[]): [T, (view: T) => void] {
  const [params, setParams] = useSearchParams()
  const first = options[0] as T
  const requested = params.get('v')
  const view = options.find((option) => option === requested) ?? first
  const setView = (next: T) => {
    setParams(
      (current) => {
        const updated = new URLSearchParams(current)
        if (next === first) updated.delete('v')
        else updated.set('v', next)
        return updated
      },
      { replace: true },
    )
  }
  return [view, setView]
}
