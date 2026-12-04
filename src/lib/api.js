// Thin wrapper over the room's JSON API. Cookies carry the session, so every
// call is same-origin with credentials.
export class ApiError extends Error {
  constructor(status, message, field = null) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    /** The input the server blamed ('login' or 'password'), when it said. */
    this.field = field
  }
}

export async function api(path, { method = 'GET', body } = {}) {
  let response
  try {
    response = await fetch(path, {
      method,
      credentials: 'same-origin',
      headers: body ? { 'content-type': 'application/json' } : undefined,
      body: body ? JSON.stringify(body) : undefined,
    })
  } catch {
    throw new ApiError(0, 'The room is offline. Check your connection.')
  }
  const data = await response.json().catch(() => null)
  if (!response.ok) throw new ApiError(response.status, data?.error ?? 'The room did not answer.', data?.field ?? null)
  return data
}
