// Who is signed in, for the screens inside the sign-in gate (RequireSignIn.tsx).
import { createContext, useContext } from 'react'

import { $api, type User } from '../api/client'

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

/** The currency amounts are written in (the profile's; euros until it loads). */
export function useCurrency(): string {
  return useProfile().data?.currency ?? 'EUR'
}
