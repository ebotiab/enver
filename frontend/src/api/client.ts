// Typed client for the API. `schema.d.ts` is generated from backend/openapi.json (`make types`):
// never edit it by hand, and regenerate it whenever an API route or model changes.
import { MutationCache, QueryClient } from '@tanstack/react-query'
import createFetchClient from 'openapi-fetch'
import createQueryClient from 'openapi-react-query'

import { toast } from '../ui/toast'
import { statusInErrors, statusOf } from './errors'
import type { components, paths } from './schema'

// Same origin everywhere: in development Vite proxies /api to the local API, and in production
// Vercel routes /api to the API (vercel.json). No CORS, no API URL in the bundle.
export const api = createFetchClient<paths>()
api.use(statusInErrors)

/**
 * The same client as React hooks (TanStack Query), typed from the schema:
 *
 *   const tasks = $api.useQuery('get', '/api/tasks')
 *   const save = $api.useMutation('post', '/api/tasks')
 *   save.mutate({ body: { title } })
 */
export const $api = createQueryClient(api)

/**
 * One cache for the app. Every successful change refetches what is on screen: the areas feed
 * each other (a meal changes the shopping list, a workout changes today), and the data is small,
 * so "refetch everything visible" is simpler and safer than tracking who depends on whom.
 * A failed change says so once, here, instead of in every form; a conflict (409: a repeated name)
 * is the exception, because the form that caused it words it better (`statusOf`, api/errors.ts).
 */
export const queryClient: QueryClient = new QueryClient({
  defaultOptions: { queries: { staleTime: 15_000, retry: 1 } },
  mutationCache: new MutationCache({
    onSuccess: () => queryClient.invalidateQueries(),
    onError: (error) => {
      if (statusOf(error) !== 409) toast('No se ha podido guardar. Inténtalo de nuevo.')
    },
  }),
})

// The API's models, by the names the backend gives them.
type Schemas = components['schemas']
export type User = Schemas['User']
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
