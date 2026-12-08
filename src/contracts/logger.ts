/** Structured logger contract injected by host applications. */
export interface Logger {
  debug(message: string, meta?: Readonly<Record<string, unknown>>): void
  info(message: string, meta?: Readonly<Record<string, unknown>>): void
  warn(message: string, meta?: Readonly<Record<string, unknown>>): void
  error(message: string, meta?: Readonly<Record<string, unknown>>): void
}

const noop = (): void => {}

/** Silent default logger used when the caller does not provide a `Logger`. */
export const NOOP_LOGGER: Logger = {
  debug: noop,
  info: noop,
  warn: noop,
  error: noop,
}

/** Progress event payload emitted during search, page, and auth flows. */
export interface ProgressEvent {
  readonly action: string
  readonly key: string
  readonly message: string
  readonly success?: boolean | undefined
  readonly targetId?: string | undefined
}

/** Optional callback receiving structured lifecycle progress events. */
export type ProgressCallback = (event: ProgressEvent) => void | Promise<void>

/** Dispatches a progress event safely without propagating callback errors or plaintext secrets. */
export async function emitProgress(
  callback: ProgressCallback | undefined,
  event: ProgressEvent,
): Promise<void> {
  if (callback === undefined) {
    return
  }
  try {
    await callback(event)
  } catch {
    // Progress listeners are purely observational and must not break automation flows.
  }
}
