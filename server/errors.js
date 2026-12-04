/** An error safe to show the player. Anything else becomes a 500. */
export class HttpError extends Error {
  constructor(status, message) {
    super(message)
    this.name = 'HttpError'
    this.status = status
  }
}

export const bad = (message) => new HttpError(400, message)
export const unauthorized = () => new HttpError(401, 'Sign in first.')
export const notFound = (message = 'Not found.') => new HttpError(404, message)
