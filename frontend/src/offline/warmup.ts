// Asks ahead for what a person needs most when the connection goes: the day, the tasks, and the
// week's menu and shopping list. With them in the cache (and so in the copy kept on the device),
// the shopping list is there in the supermarket even if its tab was not opened at home.
//
// Each query is asked exactly as its screen asks it, so they share one entry of the cache: when
// a screen changes what it asks, change it here too (e2e/offline-data.spec.ts checks the list).
import { $api, queryClient } from '../api/client'
import { addDays, mondayOf, today } from '../lib/dates'

export function warmUp(): void {
  const date = today()
  const monday = mondayOf(date)
  // What is fresh is not asked again, and a failure is the screen's to show, not this one's.
  void queryClient.prefetchQuery(
    $api.queryOptions('get', '/api/today', { params: { query: { date } } }),
  )
  // Tomorrow's too: opened without a connection the next morning, Hoy has something to show.
  void queryClient.prefetchQuery(
    $api.queryOptions('get', '/api/today', { params: { query: { date: addDays(date, 1) } } }),
  )
  void queryClient.prefetchQuery($api.queryOptions('get', '/api/profile'))
  void queryClient.prefetchQuery($api.queryOptions('get', '/api/tasks'))
  void queryClient.prefetchQuery(
    $api.queryOptions('get', '/api/meals', {
      params: { query: { start: monday, end: addDays(monday, 6) } },
    }),
  )
  void queryClient.prefetchQuery($api.queryOptions('get', '/api/recipes'))
  void queryClient.prefetchQuery(
    $api.queryOptions('get', '/api/shopping/{week}', { params: { path: { week: monday } } }),
  )
}
