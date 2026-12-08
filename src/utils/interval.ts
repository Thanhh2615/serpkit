import type { IntervalRange, ResolvedInterval } from '../contracts/types.js'
import { SerpKitError } from '../errors.js'

function parseIntervalBound(raw: number | string, fieldName: string): number {
  if (typeof raw === 'number') {
    if (!Number.isFinite(raw) || raw < 0) {
      throw new SerpKitError({
        code: 'INVALID_INPUT',
        message: `Interval bound "${fieldName}" must be a non-negative finite number`,
      })
    }
    return raw
  }

  const trimmed = raw.trim()
  if (trimmed.length === 0) {
    throw new SerpKitError({
      code: 'INVALID_INPUT',
      message: `Interval bound "${fieldName}" must not be empty`,
    })
  }

  const parsed = Number(trimmed)
  if (!Number.isFinite(parsed) || parsed < 0) {
    throw new SerpKitError({
      code: 'INVALID_INPUT',
      message: `Interval bound "${fieldName}" must be a non-negative finite numeric string`,
    })
  }
  return parsed
}

/** Validates, coerces numeric strings, and orders `[min, max]` interval bounds. */
export function normalizeInterval(range: IntervalRange): {
  readonly min: number
  readonly max: number
} {
  const from = parseIntervalBound(range.from, 'from')
  const to = parseIntervalBound(range.to, 'to')
  return from <= to ? { min: from, max: to } : { min: to, max: from }
}

/** Returns a random integer in `[min, max]` inclusive (auto-orders swapped bounds). */
export function randomInt(min: number, max: number): number {
  const low = Math.ceil(Math.min(min, max))
  const high = Math.floor(Math.max(min, max))
  if (high <= low) {
    return low
  }
  return Math.floor(Math.random() * (high - low + 1)) + low
}

/** Returns a random floating-point number in `[min, max]` (auto-orders swapped bounds). */
export function randomFloat(min: number, max: number): number {
  const low = Math.min(min, max)
  const high = Math.max(min, max)
  if (high === low) {
    return low
  }
  return low + Math.random() * (high - low)
}

/** Samples a duration inside `range` (seconds) and returns seconds, milliseconds, and target epoch ms. */
export function randomInterval(range: IntervalRange): ResolvedInterval {
  const { min, max } = normalizeInterval(range)
  const value =
    Number.isInteger(min) && Number.isInteger(max)
      ? randomInt(min, max)
      : randomFloat(min, max)
  const millisecond = Math.round(value * 1000)
  return {
    time: Date.now() + millisecond,
    millisecond,
    number: value,
  }
}

/** Throws `SerpKitError('ABORTED')` immediately if `signal` is already aborted. */
export function throwIfAborted(signal?: AbortSignal): void {
  if (signal?.aborted) {
    throw new SerpKitError({
      code: 'ABORTED',
      message: 'Operation aborted',
      cause: signal.reason,
    })
  }
}

/** Sleeps for `ms` milliseconds while cleaning up timers and `AbortSignal` listeners without leaks. */
export function sleepAbortable(ms: number, signal?: AbortSignal): Promise<void> {
  if (!Number.isFinite(ms) || ms < 0) {
    return Promise.reject(
      new SerpKitError({
        code: 'INVALID_INPUT',
        message: 'Sleep duration must be a non-negative finite number',
      }),
    )
  }

  try {
    throwIfAborted(signal)
  } catch (error: unknown) {
    return Promise.reject(error)
  }
  if (ms === 0) {
    return Promise.resolve()
  }

  return new Promise<void>((resolve, reject) => {
    let settled = false
    let timer: ReturnType<typeof setTimeout> | undefined

    const cleanup = (): void => {
      if (timer !== undefined) {
        clearTimeout(timer)
        timer = undefined
      }
      if (signal !== undefined) {
        signal.removeEventListener('abort', onAbort)
      }
    }

    const onAbort = (): void => {
      if (settled) {
        return
      }
      settled = true
      cleanup()
      reject(
        new SerpKitError({
          code: 'ABORTED',
          message: 'Operation aborted',
          cause: signal?.reason,
        }),
      )
    }

    if (signal !== undefined) {
      signal.addEventListener('abort', onAbort, { once: true })
    }

    timer = setTimeout(() => {
      if (settled) {
        return
      }
      settled = true
      cleanup()
      resolve()
    }, ms)
  })
}

/** Sleeps for a random duration within `range` seconds, respecting `signal`. */
export async function waitInterval(
  range: IntervalRange,
  signal?: AbortSignal,
): Promise<void> {
  throwIfAborted(signal)
  const resolved = randomInterval(range)
  await sleepAbortable(resolved.millisecond, signal)
}
