// What every browser test starts from: a signed-in person, a fixed "now", and an API answered by
// the test itself. The tests check the visor; the API's own rules are pytest's job.
//
//   const api = await mockApi(page, { 'GET /api/tasks': [task] })
//   await page.goto('/agenda?v=tareas')
//   …
//   expect(api.sent('POST /api/tasks')).toEqual([{ title: 'Nueva', … }])
import type { Page, Route } from '@playwright/test'

/** The day every test runs on: Monday 30 November 2026, 10:00 in Madrid. */
export const TODAY = '2026-11-30'
export const NOW = new Date('2026-11-30T10:00:00+01:00')

export const user = { id: 1, email: 'ada@example.com', is_admin: false }

export const profile = {
  email: user.email,
  display_name: 'Ada',
  timezone: 'Europe/Madrid',
  currency: 'EUR',
  height_cm: 170,
  target_weight_kg: 68,
  birth_year: null,
  sex: null,
  activity_level: null,
  portion_factor: 1,
  assistant_notes: '',
  shared_expenses: false,
  day_routine: {
    wake_up: null,
    breakfast: null,
    lunch: null,
    snack: null,
    dinner: null,
    bed: null,
  },
}

/** What the profile suggests for a serving: nothing yet, for lack of data. */
export const noPortion = {
  portion_factor: 1,
  suggested: null,
  missing: ['weight', 'birth_year', 'sex', 'activity_level'],
  under_18: false,
  weight_kg: null,
  weight_day: null,
  age: null,
  resting_kcal: null,
  daily_kcal: null,
  reference_kcal: 2000,
}

/** An empty day: override the parts a test cares about. */
export const emptyToday = {
  date: TODAY,
  display_name: 'Ada',
  events: [],
  unavailable_calendars: [],
  tasks: [],
  open_task_count: 0,
  habits: [],
  meals: [],
  routines: [],
  other_workouts: [],
  weight: null,
  spending: { month: '2026-11', spent_cents: 0, budget_cents: null },
}

export const emptySummary = {
  assets_cents: 0,
  debts_cents: 0,
  net_worth_cents: 0,
  history: [],
  spending: {
    month: '2026-11',
    spent_cents: 0,
    income_cents: 0,
    budget_cents: null,
    by_category: [],
    planned: [],
    planned_cents: 0,
    planned_income: [],
    planned_income_cents: null,
    available_cents: null,
  },
}

/** A month with nothing shared (the shared-expenses module). */
export const emptyShared = {
  month: '2026-11',
  total_cents: 0,
  own_cents: 0,
  to_collect_cents: 0,
  to_pay_cents: 0,
  transactions: [],
}

/** The JSON to answer with, or a function of the request's route that returns it. */
type Answer = unknown

/** Answers by `METHOD /path` (no query string); `*` in a path matches one segment. */
type Answers = Record<string, Answer>

const DEFAULTS: Answers = {
  'GET /api/auth/me': user,
  'GET /api/profile': profile,
  'GET /api/profile/portion': noPortion,
  'GET /api/today': emptyToday,
  'GET /api/finance/summary': emptySummary,
  'GET /api/finance/shared': emptyShared,
  'GET /api/shopping/*': { week_start: TODAY, lines: [], extras: [], sections: [], groups: [] },
  'GET /api/shopping-sections': [],
  'GET /api/pantry/review': { reviewed_at: null },
  'GET /api/pantry/use': { uses: [] },
  'GET /api/export': { format: 'enver', version: 1 },
  'GET /api/backups': { enabled: false, keep: 14, backups: [] },
}

function matches(pattern: string, key: string): boolean {
  if (!pattern.includes('*')) return pattern === key
  const expression = pattern.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '[^/]+')
  return new RegExp(`^${expression}$`).test(key)
}

export async function mockApi(page: Page, answers: Answers = {}) {
  const all = { ...DEFAULTS, ...answers }
  const calls: { key: string; body: unknown }[] = []
  let offline = false
  await page.clock.setFixedTime(NOW)
  // By path, not by glob: `**/api/**` would also catch the visor's own modules in /src/api/.
  await page.route(
    (url) => url.pathname.startsWith('/api/'),
    async (route) => {
      // Without a connection a request never gets an answer, and never counts as sent.
      if (offline) return route.abort('internetdisconnected')
      const request = route.request()
      const key = `${request.method()} ${new URL(request.url()).pathname}`
      const body: unknown = request.postDataJSON()
      calls.push({ key, body })
      // The most specific answer wins: an exact path before a pattern.
      const found =
        Object.keys(all).find((pattern) => pattern === key) ??
        Object.keys(all).find((pattern) => matches(pattern, key))
      if (found) {
        const answer = all[found]
        const json =
          typeof answer === 'function' ? await (answer as (r: Route) => unknown)(route) : answer
        return route.fulfill({ json })
      }
      // Anything not listed: an empty list for a read, "done" for a change that echoes its body
      // (created, for a POST: a guided workout's save answered 200 was already there).
      if (request.method() === 'GET') return route.fulfill({ json: [] })
      if (request.method() === 'DELETE') return route.fulfill({ status: 204 })
      const status = request.method() === 'POST' ? 201 : 200
      return route.fulfill({ status, json: { id: 999, ...(body as object) } })
    },
  )
  return {
    /** The bodies sent to `METHOD /path` (with `*` for one segment), in order. */
    sent: (pattern: string) =>
      calls.filter((call) => matches(pattern, call.key)).map((call) => call.body),
    /** Change an answer mid-test, e.g. what a list returns after a save. */
    answer: (key: string, answer: Answer) => {
      all[key] = answer
    },
    /**
     * Takes the connection away, or gives it back: no request to the API gets an answer, and
     * the browser itself is offline (so a page only opens if the service worker has it).
     */
    offline: async (on: boolean) => {
      offline = on
      await page.context().setOffline(on)
    },
  }
}
