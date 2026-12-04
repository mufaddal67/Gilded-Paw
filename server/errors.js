/** An error safe to show the player. Anything else becomes a 500. */
export class HttpError extends Error {
  constructor(status, message, field) {
    super(message)
    this.name = 'HttpError'
    this.status = status
    /** Which form input was at fault ('login' or 'password'), when we know. */
    this.field = field ?? null
  }
}

export const bad = (message, field) => new HttpError(400, message, field)
export const unauthorized = () => new HttpError(401, 'Sign in first.')
export const notFound = (message = 'Not found.') => new HttpError(404, message)
