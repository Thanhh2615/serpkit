/** Machine-readable error codes emitted by `SerpKit` services and utilities. */
export type SerpKitErrorCode =
  | 'INVALID_INPUT'
  | 'INVALID_URL'
  | 'NAVIGATION_FAILED'
  | 'CAPTCHA_REQUIRED'
  | 'ELEMENT_NOT_FOUND'
  | 'AUTH_FAILED'
  | 'TOTP_ERROR'
  | 'TIMEOUT'
  | 'ABORTED'
  | 'DRIVER_UNSUPPORTED'
  | 'EVALUATION_FAILED'

/** Construction options for `SerpKitError`. */
export interface SerpKitErrorOptions {
  readonly code: SerpKitErrorCode
  readonly message: string
  readonly retryable?: boolean | undefined
  readonly details?: string | undefined
  readonly cause?: unknown
}

/** Structured SDK error carrying an explicit machine-readable `code` and `retryable` flag. */
export class SerpKitError extends Error {
  readonly code: SerpKitErrorCode
  readonly retryable: boolean
  readonly details?: string | undefined

  constructor(options: SerpKitErrorOptions) {
    super(options.message, options.cause !== undefined ? { cause: options.cause } : undefined)
    this.name = 'SerpKitError'
    this.code = options.code
    this.retryable = options.retryable ?? false
    if (options.details !== undefined) {
      this.details = options.details
    }
  }
}

/** Type guard checking whether an unknown thrown value is a `SerpKitError`. */
export function isSerpKitError(error: unknown): error is SerpKitError {
  return error instanceof SerpKitError
}
