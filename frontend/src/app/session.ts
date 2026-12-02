// Who is signed in, for the screens inside the sign-in gate (RequireSignIn.tsx).
import { createContext, useContext } from 'react'

import { $api, queryClient, type Profile, type User } from '../api/client'

type Session = { user: User; signOut: () => void }

export const SessionContext = createContext<Session | null>(null)

export function useSession(): Session {
  const session = useContext(SessionContext)
  if (!session) throw new Error('useSession needs RequireSignIn above it')
  return session
}

/** The person's settings. Shared by every screen through the query cache. */
export function useProfile() {
  return $api.useQuery('get', '/api/profile')
}

const PROFILE = $api.queryOptions('get', '/api/profile').queryKey

type ProfileChange = Partial<Omit<Profile, 'email'>>

/**
 * Save part of the profile. The API replaces the whole profile, so the rest is taken from the
 * latest one in the cache, and the change is written there before it is sent: two forms that
 * save different parts (Ajustes has two) never send each other's old values back.
 */
export function useSaveProfile() {
  const save = $api.useMutation('put', '/api/profile')

  function mutate(change: ProfileChange, options: { onSuccess?: () => void } = {}) {
    const current = queryClient.getQueryData<Profile>(PROFILE)
    if (!current) return
    const next = { ...current, ...change }
    queryClient.setQueryData(PROFILE, next)
    const { email: _email, ...body } = next
    save.mutate(
      { body },
      {
        onSuccess: options.onSuccess,
        // Not saved: show the profile as it was, and ask the API for it again. Without a
        // connection the question fails, and the unsaved change must not stay as if it were.
        onError: () => {
          queryClient.setQueryData(PROFILE, current)
          void queryClient.invalidateQueries({ queryKey: PROFILE })
        },
      },
    )
  }

  return { mutate, isPending: save.isPending }
}

/** The currency amounts are written in (the profile's; euros until it loads). */
export function useCurrency(): string {
  return useProfile().data?.currency ?? 'EUR'
}
