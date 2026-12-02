// The visor's sign-in gate. It asks /api/auth/me who is signed in and shows the form until someone
// is. The session is an HttpOnly cookie that the browser sends with every /api request by itself:
// no token ever reaches this code, so a script injected into the page cannot steal it.
//
// It also decides whose data the device keeps (src/offline/), with three rules:
//
// - If the server confirmed this person's session less than a week ago, the app opens at once
//   with what the device has and asks the server behind: that is what lets it open without a
//   connection. The server still decides: its answer replaces what was assumed.
// - When the server says nobody is signed in (401), to this file or to any request, the form
//   comes back and the copy of the data kept on the device is erased. The same when another
//   account signs in. The ticks that wait to be sent (offline/outbox.ts) are the exception:
//   after a 401 they stay on the device, with the names of what was ticked, for the same
//   person to sign in again; another account, or signing out, drops them.
// - Signing out needs the server: without a connection the session would stay alive there, so
//   it is refused and said.
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from 'react'

import { api, onUnauthorized, queryClient, type User } from './api/client'
import { SessionContext } from './app/session'
import { Wordmark } from './app/Wordmark'
import { forget, keep, remembered, restore, welcome } from './offline/device'
import * as outbox from './offline/outbox'
import { Button } from './ui/Button'
import { TextField } from './ui/Field'
import { toast } from './ui/toast'

type State =
  | { status: 'loading' }
  | { status: 'error' }
  | { status: 'offline' }
  | { status: 'signed-out' }
  | { status: 'signed-in'; user: User }

const UNAVAILABLE = 'El servidor no responde. Inténtalo más tarde.'
// The request never got an answer and the device has nobody to open as: the installed app
// opens without a connection, but nobody can be told apart without the server.
const OFFLINE = 'Sin conexión. Abre Enver con conexión para poder entrar.'
/** A session in use is confirmed again this often, when the app comes back to the front. */
const CONFIRM_EVERY_MS = 60 * 60 * 1000

// Counts the times someone signed in or out here. An answer from the server that was asked for
// before the last of them is about another moment, and is dropped: signing out while the app
// was still asking who is signed in must not be undone by the answer.
let turns = 0

export function RequireSignIn({ children }: { children: ReactNode }) {
  const [state, setState] = useState<State>({ status: 'loading' })
  // Counts the times the server is asked who is signed in: each change asks again.
  const [attempt, setAttempt] = useState(0)
  const user = state.status === 'signed-in' ? state.user : null
  // Who the app is open as, for the effect that asks the server again later.
  const current = useRef<User | null>(null)
  useEffect(() => {
    current.current = user
  }, [user])
  const asked = useRef(0)

  const enter = useCallback((signedIn: User) => {
    // The same person again (the server confirming them) changes nothing on screen.
    setState((now) =>
      now.status === 'signed-in' && now.user.id === signedIn.id
        ? now
        : { status: 'signed-in', user: signedIn },
    )
  }, [])

  /** Nobody is signed in any more: nothing of the person stays in memory or on the device. */
  const leave = useCallback(() => {
    turns += 1
    queryClient.clear()
    void forget()
    setState({ status: 'signed-out' })
  }, [])

  useEffect(() => {
    let active = true
    async function ask() {
      asked.current = Date.now()
      const turn = turns
      const stale = () => !active || turn !== turns
      // The first time, open as whoever the device remembers, with what it has of them.
      let known = current.current
      if (!known) {
        known = await remembered()
        if (known) await restore(queryClient, known)
        if (stale()) return
        if (known) enter(known)
      }
      try {
        const { data, response } = await api.GET('/api/auth/me')
        if (stale()) return
        if (data) {
          if (known && known.id !== data.id) {
            // The browser's session is someone else's (they signed in from another window):
            // nothing of the person this window was open as stays, in memory or on the device.
            queryClient.clear()
            await forget()
          }
          await welcome(queryClient, data)
          if (!stale()) enter(data)
        } else if (response.status === 401) leave()
        else if (!known) setState({ status: 'error' })
      } catch {
        // No answer. With someone known the app stays open on what it has.
        if (!stale() && !known) setState({ status: 'offline' })
      }
    }
    void ask()
    return () => {
      active = false
    }
  }, [attempt, enter, leave])

  // The server may say that the session is over in its answer to any request.
  useEffect(() => onUnauthorized(leave), [leave])

  // While someone is signed in, what they see is kept on the device, and the ticks they make
  // without a connection are theirs to send. When the session only ended, those wait on the
  // device for them to sign in again; another account drops them (outbox.ts).
  useEffect(() => {
    if (!user) return
    const stop = keep(queryClient, user)
    outbox.open(user.id)
    return () => {
      stop()
      outbox.close()
    }
  }, [user])

  // Ask again when the connection or the app comes back: an installed app has no reload button,
  // and a phone brings it back from the background as it was. Without an answer yet, at once;
  // with someone signed in, now and then, so that the device knows the session is still alive.
  const unanswered = state.status === 'offline' || state.status === 'error'
  const signedIn = state.status === 'signed-in'
  useEffect(() => {
    if (!unanswered && !signedIn) return
    const again = () => {
      if (document.visibilityState !== 'visible') return
      if (unanswered || Date.now() - asked.current > CONFIRM_EVERY_MS) {
        setAttempt((count) => count + 1)
      }
    }
    window.addEventListener('online', again)
    document.addEventListener('visibilitychange', again)
    return () => {
      window.removeEventListener('online', again)
      document.removeEventListener('visibilitychange', again)
    }
  }, [unanswered, signedIn])

  const session = useMemo(() => {
    if (!user) return null
    return {
      user,
      signOut: () => {
        // Signed out is what the server says. If it could not be asked, or refused, the session
        // is still alive there and the device would only seem signed out: better not to pretend.
        // And what waits to be sent goes first: signing out would lose it without a word.
        void outbox
          .flush()
          .then(() => {
            // The session ended while they were being sent: the form is already there, and
            // what waits stays for when this person signs in again.
            if (!outbox.isOpenFor(user.id)) return undefined
            if (outbox.waiting() > 0) {
              toast('Quedan cambios por enviar: no se puede cerrar la sesión todavía.')
              return undefined
            }
            return api.POST('/api/auth/logout').then(({ response }) => {
              if (response.ok) {
                outbox.clear()
                leave()
              } else if (response.status === 401) leave()
              else toast('No se ha podido cerrar la sesión. Inténtalo de nuevo.')
            })
          })
          .catch(() => toast('Sin conexión: no se puede cerrar la sesión ahora.'))
      },
    }
  }, [user, leave])

  if (session) {
    // By account: if the server says that someone else is signed in, every screen starts again
    // from nothing instead of going on with what it was showing.
    return (
      <SessionContext key={session.user.id} value={session}>
        {children}
      </SessionContext>
    )
  }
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
        <SignInForm
          onSignedIn={(signedIn) => {
            turns += 1
            void welcome(queryClient, signedIn).finally(() => enter(signedIn))
          }}
        />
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
