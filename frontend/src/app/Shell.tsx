// The frame around every screen: a side rail on wide screens, a bottom bar on phones, and the
// "Añadir" button that is always one tap away. The frame takes the colour of the current area.
import { onlineManager } from '@tanstack/react-query'
import { Plus, Settings } from 'lucide-react'
import { useEffect, useState, type CSSProperties } from 'react'
import { Link, NavLink, Outlet, useLocation } from 'react-router'

import { $api } from '../api/client'
import { cx } from '../lib/cx'
import { Button } from '../ui/Button'
import { Toaster } from '../ui/Toaster'
import { warmUp } from '../offline/warmup'
import { AREAS, areaOfPath } from './areas'
import { OfflineNotice } from './OfflineNotice'
import { QuickAdd } from './QuickAdd'
import { useProfile } from './session'
import { Wordmark } from './Wordmark'

/** The first time, tell the API the browser's time zone, so "today" is the person's today. */
function useTimezoneSync() {
  const profile = useProfile().data
  const { mutate } = $api.useMutation('put', '/api/profile')
  useEffect(() => {
    if (!profile || profile.timezone) return
    const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone
    if (timezone) mutate({ body: { ...profile, timezone } })
  }, [profile, mutate])
}

/** Asks ahead for what is needed without a connection, on entering and when it comes back. */
function useWarmUp() {
  useEffect(() => {
    warmUp()
    return onlineManager.subscribe((online) => {
      if (online) warmUp()
    })
  }, [])
}

export function Shell() {
  const { pathname } = useLocation()
  const [adding, setAdding] = useState(false)
  const current = areaOfPath(pathname)
  useTimezoneSync()
  useWarmUp()

  return (
    <div className="min-h-dvh lg:pl-60" style={{ '--accent': current.color } as CSSProperties}>
      <aside className="fixed inset-y-0 left-0 hidden w-60 flex-col border-r border-line bg-surface px-3 py-6 lg:flex">
        <Link to="/" className="px-3">
          <Wordmark />
        </Link>
        <nav aria-label="Secciones" className="mt-8 grid gap-1">
          {AREAS.map(({ name, label, path, color, icon: Icon }) => (
            <NavLink
              key={name}
              to={path}
              end={path === '/'}
              style={{ '--accent': color } as CSSProperties}
              className={({ isActive }) =>
                cx(
                  'flex items-center gap-3 rounded-xl px-3 py-2.5 font-medium transition-colors',
                  isActive ? 'bg-accent-soft text-ink' : 'text-ink-soft hover:text-ink',
                )
              }
            >
              <Icon className="size-5 text-accent" aria-hidden />
              {label}
            </NavLink>
          ))}
        </nav>
        <Button className="mt-6" onClick={() => setAdding(true)}>
          <Plus className="size-5" aria-hidden />
          Añadir
        </Button>
        <NavLink
          to="/ajustes"
          className={({ isActive }) =>
            cx(
              'mt-auto flex items-center gap-3 rounded-xl px-3 py-2.5 font-medium',
              isActive ? 'bg-accent-soft text-ink' : 'text-ink-soft hover:text-ink',
            )
          }
        >
          <Settings className="size-5" aria-hidden />
          Ajustes
        </NavLink>
      </aside>

      <div className="flex items-center justify-between px-4 pt-3 lg:hidden">
        <Link to="/">
          <Wordmark />
        </Link>
        <Link
          to="/ajustes"
          aria-label="Ajustes"
          className="flex size-10 items-center justify-center rounded-full text-ink-soft hover:text-ink"
        >
          <Settings className="size-5" aria-hidden />
        </Link>
      </div>

      <OfflineNotice />
      <main className="mx-auto max-w-5xl px-4 pt-4 pb-28 sm:px-6 lg:px-10 lg:pt-10 lg:pb-16">
        <Outlet />
      </main>

      {/* On a phone the bar holds everything, Añadir included: a floating button would sit on
          top of the amounts at the right edge of every list. */}
      <nav
        aria-label="Secciones"
        className="pb-safe fixed inset-x-0 bottom-0 z-20 border-t border-line bg-surface lg:hidden"
      >
        <div className="mx-auto grid max-w-lg grid-cols-[repeat(5,minmax(0,1fr))_auto] items-center">
          {AREAS.map(({ name, label, path, color, icon: Icon }) => (
            <NavLink
              key={name}
              to={path}
              end={path === '/'}
              style={{ '--accent': color } as CSSProperties}
              className={({ isActive }) =>
                cx(
                  'flex flex-col items-center gap-0.5 border-t-[3px] pt-2 pb-1.5 text-xs font-medium',
                  isActive ? 'border-accent text-ink' : 'border-transparent text-ink-soft',
                )
              }
            >
              {({ isActive }) => (
                <>
                  <Icon className={cx('size-6', isActive && 'text-accent')} aria-hidden />
                  {label}
                </>
              )}
            </NavLink>
          ))}
          <button
            type="button"
            aria-label="Añadir"
            onClick={() => setAdding(true)}
            className="mx-2 flex size-12 items-center justify-center rounded-full bg-accent text-on-accent"
          >
            <Plus className="size-6" aria-hidden />
          </button>
        </div>
      </nav>

      <QuickAdd open={adding} onClose={() => setAdding(false)} />
      <Toaster />
    </div>
  )
}
