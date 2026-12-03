import { $api } from '../../api/client'

const DAY_MS = 24 * 60 * 60 * 1000

/**
 * The exercise catalog: big, and changed only by a deploy, so asked again at most once a day.
 * The browser keeps it too and asks the API whether it changed (an ETag), so asking again costs
 * an empty answer until a deploy changes it. Kept on the device like any query (src/offline/),
 * so that the pictures' names and how each exercise is done are there without a connection.
 */
export function useCatalog() {
  return $api.useQuery('get', '/api/exercises', undefined, { staleTime: DAY_MS })
}
