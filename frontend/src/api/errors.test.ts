import { describe, expect, it } from 'vitest'

import { statusInErrors, statusOf } from './errors'

async function through(response: Response): Promise<Response> {
  const onResponse = statusInErrors.onResponse as (context: {
    response: Response
  }) => Promise<Response | undefined>
  return (await onResponse({ response })) ?? response
}

describe('request errors', () => {
  it('carries the status of a refusal into its body', async () => {
    const refused = Response.json({ detail: 'There is already one.' }, { status: 409 })
    const body: unknown = await (await through(refused)).json()
    expect(body).toEqual({ detail: 'There is already one.', status: 409 })
    expect(statusOf(body)).toBe(409)
  })

  it('leaves successes and bodies that are not objects alone', async () => {
    const ok = Response.json({ id: 1 })
    expect(await through(ok)).toBe(ok)
    const text = new Response('Bad gateway', { status: 502 })
    expect(await through(text)).toBe(text)
  })

  it('has no status for a request that never got an answer', () => {
    expect(statusOf(new TypeError('Failed to fetch'))).toBeNull()
    expect(statusOf('Internal Server Error')).toBeNull()
    expect(statusOf(undefined)).toBeNull()
  })
})
