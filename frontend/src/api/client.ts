// Typed client for the API. `schema.d.ts` is generated from backend/openapi.json (`make types`):
// never edit it by hand, and regenerate it whenever an API route or model changes.
import { MutationCache, onlineManager, QueryClient } from '@tanstack/react-query'
import createFetchClient, { type Middleware } from 'openapi-fetch'
import createQueryClient from 'openapi-react-query'

import { toast } from '../ui/toast'
import { statusInErrors, statusOf, unanswered } from './errors'
import { patientFetch } from './patience'
import type { components, paths } from './schema'

/**
 * Whether there is a connection is what the requests find, not what the device claims: a phone
 * with one bar of coverage says it is online while nothing gets an answer. An answer, whatever
 * it says, means there is one; a request that fails without an answer means there is not. The
 * query library's own `onlineManager` holds it (and listens to the browser too), so coming back
 * asks again for what is on screen, and `OfflineNotice` shows it.
 */
const connection: Middleware = {
  onResponse() {
    onlineManager.setOnline(true)
    return undefined
  },
  onError({ request }) {
    // Leaving a screen cancels its requests: that is not the network's doing.
    if (!request.signal.aborted) onlineManager.setOnline(false)
  },
}

let whenUnauthorized = () => {}

/** Registers what to do when the server says nobody is signed in (the sign-in gate does). */
export function onUnauthorized(listener: () => void): () => void {
  whenUnauthorized = listener
  return () => {
    whenUnauthorized = () => {}
  }
}

/**
 * A 401 means the session is over, whichever request finds out: without this, the screens would
 * keep showing what they had with nothing to say why it no longer updates. The sign-in form's
 * own 401 is a wrong password, not a session.
 */
const session: Middleware = {
  onResponse({ response, schemaPath }) {
    if (response.status === 401 && schemaPath !== '/api/auth/login') whenUnauthorized()
    return undefined
  },
}

// Same origin everywhere: in development Vite proxies /api to the local API, and in production
// Vercel routes /api to the API (vercel.json). No CORS, no API URL in the bundle. No request
// waits for ever (./patience.ts).
export const api = createFetchClient<paths>({ fetch: patientFetch })
api.use(statusInErrors, connection, session)

/**
 * The same client as React hooks (TanStack Query), typed from the schema:
 *
 *   const tasks = $api.useQuery('get', '/api/tasks')
 *   const save = $api.useMutation('post', '/api/tasks')
 *   save.mutate({ body: { title } })
 */
export const $api = createQueryClient(api)

const WEEK_MS = 7 * 24 * 60 * 60 * 1000

/**
 * One cache for the app. Every successful change refetches what is on screen: the areas feed
 * each other (a meal changes the shopping list, a workout changes today), and the data is small,
 * so "refetch everything visible" is simpler and safer than tracking who depends on whom.
 * A failed change says so once, here, instead of in every form; a conflict (409: a repeated name)
 * is the exception, because the form that caused it words it better (`statusOf`, api/errors.ts).
 *
 * Without a connection the app is read-only but for ticks (src/offline/): requests made here
 * are always tried and fail at once (`networkMode: 'always'`), never held back to be sent later
 * behind the person's back, and what was seen stays in memory for a week so that the copy on
 * the device keeps it. A tick does not go through a mutation of this cache: it goes through
 * the outbox (src/offline/outbox.ts), which keeps it and says that it waits.
 */
export const queryClient: QueryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 15_000,
      retry: 1,
      gcTime: WEEK_MS,
      networkMode: 'always',
      refetchOnReconnect: true,
    },
    mutations: { networkMode: 'always' },
  },
  mutationCache: new MutationCache({
    onSuccess: () => queryClient.invalidateQueries(),
    onError: (error) => {
      const status = statusOf(error)
      // A conflict is the form's to word; an ended session shows the sign-in form.
      if (status === 409 || status === 401) return
      toast(
        unanswered(error)
          ? 'Sin conexión: no se ha guardado.'
          : 'No se ha podido guardar. Inténtalo de nuevo.',
      )
    },
  }),
})

// The API's models, by the names the backend gives them.
type Schemas = components['schemas']
export type User = Schemas['User']
export type AssistantAnswer = Schemas['Answer']
export type AssistantChange = Schemas['Change']
export type Profile = Schemas['Profile']
export type PortionSuggestion = Schemas['PortionSuggestion']
export type Today = Schemas['Today']
export type Task = Schemas['Task']
export type TaskInput = Schemas['TaskInput']
export type Event = Schemas['Event']
export type AgendaEvent = Schemas['AgendaEvent']
export type ExternalCalendar = Schemas['ExternalCalendar']
export type EventInput = Schemas['EventInput']
export type Habit = Schemas['Habit']
export type HabitCheck = Schemas['HabitCheck']
export type Routine = Schemas['Routine']
export type RoutineInput = Schemas['RoutineInput']
export type Guideline = Schemas['Guideline']
export type Exercise = Schemas['Exercise']
export type CatalogExercise = Schemas['CatalogExercise']
export type Workout = Schemas['Workout']
export type WorkoutInput = Schemas['WorkoutInput']
export type WorkoutSet = Schemas['WorkoutSet']
export type ExerciseProgress = Schemas['ExerciseProgress']
export type Measurement = Schemas['Measurement']
export type Recipe = Schemas['Recipe']
export type RecipeInput = Schemas['RecipeInput']
export type Ingredient = Schemas['Ingredient']
export type Meal = Schemas['Meal']
export type MealInput = Schemas['MealInput']
export type MenuTemplate = Schemas['MenuTemplate']
export type PantryItem = Schemas['PantryItem']
export type PantryUse = Schemas['PantryUse']
export type PantryUseLine = Schemas['PantryUseLine']
export type ShoppingList = Schemas['ShoppingList']
export type ShoppingLine = Schemas['ShoppingLine']
export type ShoppingSection = Schemas['ShoppingSection']
export type Account = Schemas['Account']
export type AccountInput = Schemas['AccountInput']
export type Category = Schemas['Category']
export type Transaction = Schemas['Transaction']
export type TransactionInput = Schemas['TransactionInput']
export type FixedExpense = Schemas['FixedExpense']
export type FixedExpenseInput = Schemas['FixedExpenseInput']
export type PlannedExpense = Schemas['PlannedExpense']
export type PlannedIncome = Schemas['PlannedIncome']
export type ExpectedIncome = Schemas['ExpectedIncome']
export type FinanceSummary = Schemas['FinanceSummary']
export type YearSummary = Schemas['YearSummary']
export type SavingsGoal = Schemas['SavingsGoal']
export type FlatItem = Schemas['FlatItem']
export type ImportCandidate = Schemas['ImportCandidate']
export type ImportPreview = Schemas['ImportPreview']
export type AutomaticBackups = Schemas['AutomaticBackups']
export type StoredBackup = Schemas['StoredBackup']
export type Note = Schemas['Note']
export type NoteSummary = Schemas['NoteSummary']
