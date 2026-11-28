// Result type for Server Actions.
//
// In production builds React strips the message of an Error thrown from a
// Server Action (the client only gets a generic message + digest), so
// user-facing errors are RETURNED, never thrown. `message` is an Arabic UI
// string; the client passes it through useT() for English.

export type ActionResult<T = void> =
  | { ok: true; data: T }
  | { ok: false; code: ErrorCode; message: string }

export const ERROR_CODES = {
  NOT_AUTHENTICATED: 'NOT_AUTHENTICATED',
  NOT_FOUND:         'NOT_FOUND',
  VALIDATION_ERROR:  'VALIDATION_ERROR',
  DUPLICATE:         'DUPLICATE',
  UNKNOWN:           'UNKNOWN',
} as const

export type ErrorCode = typeof ERROR_CODES[keyof typeof ERROR_CODES]

export function ok(): ActionResult<void>
export function ok<T>(data: T): ActionResult<T>
export function ok<T>(data?: T): ActionResult<T | void> {
  return { ok: true, data }
}

export function fail(code: ErrorCode, message: string): { ok: false; code: ErrorCode; message: string } {
  return { ok: false, code, message }
}

export const notAuthenticated = () => fail(ERROR_CODES.NOT_AUTHENTICATED, 'يجب تسجيل الدخول')
export const unknownError     = () => fail(ERROR_CODES.UNKNOWN, 'حدث خطأ غير متوقع')
