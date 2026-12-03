import { $api } from '../../api/client'

/**
 * The exercise catalog, asked once: it only changes with a new version of the app, and it is
 * big (the browser also keeps it a day). Kept on the device like any query (src/offline/), so
 * that the pictures' names and how each exercise is done are there without a connection.
 */
export function useCatalog() {
  return $api.useQuery('get', '/api/exercises', undefined, { staleTime: Infinity })
}
