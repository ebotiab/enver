// The visor's sign-in gate. It asks /api/auth/me who is signed in and shows the form until someone
// is. The session is an HttpOnly cookie that the browser sends with every /api request by itself:
// no token ever reaches this code, so a script injected into the page cannot steal it.
import { useEffect, useMemo, useState, type FormEvent, type ReactNode } from 'react'

import { api, queryClient, type User } from './api/client'
import { SessionContext } from './app/session'
import { Wordmark } from './app/Wordmark'
import { Button } from './ui/Button'
import { TextField } from './ui/Field'

type State =
  | { status: 'loading' }
  | { status: 'error' }
  | { status: 'offline' }
  | { status: 'signed-out' }
  | { status: 'signed-in'; user: User }

const UNAVAILABLE = 'El servidor no responde. Inténtalo más tarde.'
// The request never got an answer: the installed app opens without a connection, but nobody
// can be told apart without the server.
const OFFLINE = 'Sin conexión. Abre Enver con conexión para poder entrar.'

export function RequireSignIn({ children }: { children: ReactNode }) {
  const [state, setState] = useState<State>({ status: 'loading' })
  // Counts the times the server is asked who is signed in: each change asks again.
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let active = true
    api
      .GET('/api/auth/me')
      .then(({ data, response }) => {
        if (!active) return
        if (data) setState({ status: 'signed-in', user: data })
        else setState(response.status === 401 ? { status: 'signed-out' } : { status: 'error' })
      })
      .catch(() => {
        if (active) setState({ status: 'offline' })
      })
    return () => {
      active = false
    }
  }, [attempt])

  // Without an answer, ask again when the connection or the app comes back: an installed app has
  // no reload button, and a phone brings it back from the background as it was.
  const unanswered = state.status === 'offline' || state.status === 'error'
  useEffect(() => {
    if (!unanswered) return
    const again = () => {
      if (document.visibilityState === 'visible') setAttempt((count) => count + 1)
    }
    window.addEventListener('online', again)
    document.addEventListener('visibilitychange', again)
    return () => {
      window.removeEventListener('online', again)
      document.removeEventListener('visibilitychange', again)
    }
  }, [unanswered])

  const user = state.status === 'signed-in' ? state.user : null
  const session = useMemo(() => {
    if (!user) return null
    const signedOut = () => {
      // Nothing of this person stays in memory for whoever uses the browser next.
      queryClient.clear()
      setState({ status: 'signed-out' })
    }
    return {
      user,
      signOut: () => {
        api.POST('/api/auth/logout').then(signedOut).catch(signedOut)
      },
    }
  }, [user])

  if (session) return <SessionContext value={session}>{children}</SessionContext>
  return (
    <main className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center px-6 py-10">
      <h1 className="mb-1">
        <Wordmark />
      </h1>
      <p className="mb-8 text-ink-soft">Tu día, tu deporte, tu comida y tu dinero.</p>
      {state.status === 'loading' && <p className="text-ink-faint">Cargando…</p>}
      {state.status === 'error' && <p role="alert">{UNAVAILABLE}</p>}
      {state.status === 'offline' && <p role="alert">{OFFLINE}</p>}
      {state.status === 'signed-out' && (
        <SignInForm onSignedIn={(signedIn) => setState({ status: 'signed-in', user: signedIn })} />
      )}
    </main>
  )
}

// What the form says for each refusal of POST /api/auth/login.
const PROBLEMS: Record<number, string> = {
  401: 'El correo o la contraseña no son correctos.',
  429: 'Demasiados intentos. Espera un minuto.',
}

function SignInForm({ onSignedIn }: { onSignedIn: (user: User) => void }) {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [problem, setProblem] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setBusy(true)
    api
      .POST('/api/auth/login', { body: { email, password } })
      .then(({ data, response }) => {
        setBusy(false)
        if (data) onSignedIn(data)
        else setProblem(PROBLEMS[response.status] ?? UNAVAILABLE)
      })
      .catch(() => {
        setBusy(false)
        setProblem(UNAVAILABLE)
      })
  }

  return (
    <form aria-label="Iniciar sesión" onSubmit={submit} className="grid gap-4">
      <TextField
        label="Correo"
        type="email"
        autoComplete="username"
        required
        value={email}
        onChange={(event) => setEmail(event.target.value)}
      />
      <TextField
        label="Contraseña"
        type="password"
        autoComplete="current-password"
        required
        value={password}
        onChange={(event) => setPassword(event.target.value)}
      />
      {problem && (
        <p role="alert" className="text-sm text-danger">
          {problem}
        </p>
      )}
      <Button type="submit" disabled={busy}>
        Entrar
      </Button>
    </form>
  )
}
