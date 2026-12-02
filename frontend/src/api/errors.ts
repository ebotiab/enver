// Why a request failed, for the few forms that word a specific refusal (a repeated name).
//
// The typed client reports a failure as the body of the response, without its status. This
// middleware copies the status into that body, so a form can tell a conflict from anything else
// without reading the API's wording:
//
//   save.mutate(…, { onError: (error) => statusOf(error) === 409 && setTaken(true) })
import type { Middleware } from 'openapi-fetch'

export const statusInErrors: Middleware = {
  async onResponse({ response }) {
    if (response.ok) return undefined
    const body: unknown = await response
      .clone()
      .json()
      .catch(() => null)
    if (typeof body !== 'object' || body === null || Array.isArray(body)) return undefined
    return Response.json({ ...body, status: response.status }, { status: response.status })
  },
}

/** The HTTP status of a failed request, or null when it never got an answer. */
export function statusOf(error: unknown): number | null {
  if (typeof error !== 'object' || error === null || !('status' in error)) return null
  return typeof error.status === 'number' ? error.status : null
}

/**
 * Whether a request failed without an answer (no connection), as opposed to an answer that
 * refused it: the first is thrown by the browser, the second is the body of a response.
 */
export function unanswered(error: unknown): boolean {
  return error instanceof Error
}
