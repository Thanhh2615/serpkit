import type { PageDriver } from '../contracts/driver.js'
import { NOOP_LOGGER, emitProgress } from '../contracts/logger.js'
import type { Logger, ProgressCallback } from '../contracts/logger.js'
import type {
  ScrollOptions,
  ScrollWithTypeOptions,
  VisitUrlOptions,
} from '../contracts/options.js'
import { SerpKitError } from '../errors.js'
import { DEFAULT_REFERRERS, DEFAULT_TIMINGS } from '../profiles/defaults.js'
import {
  normalizeInterval,
  randomFloat,
  randomInt,
  sleepAbortable,
  throwIfAborted,
  waitInterval,
} from '../utils/interval.js'
import { validateHttpUrl } from '../utils/url.js'
import type { InteractionService, ServiceContextHooks } from './interaction.js'

export interface PageServiceOptions extends ServiceContextHooks {
  readonly navigationTimeoutMs?: number | undefined
}

function resolveReferrerUrl(referrer: string | undefined): string | undefined {
  if (referrer === undefined) {
    return undefined
  }
  const trimmed = referrer.trim()
  if (trimmed.length === 0) {
    return undefined
  }
  switch (trimmed) {
    case 'google':
      return DEFAULT_REFERRERS.google
    case 'bing':
      return DEFAULT_REFERRERS.bing
    case 'duckduckgo':
      return DEFAULT_REFERRERS.duckduckgo
    default:
      return validateHttpUrl(trimmed).toString()
  }
}

/** Provides high-level page navigation, scrolling patterns, and random pointer positioning. */
export class PageService {
  readonly #driver: PageDriver
  readonly #interaction: InteractionService
  readonly #logger: Logger
  readonly #onProgress: ProgressCallback | undefined
  readonly #navigationTimeoutMs: number
  readonly #getTargetId: (() => string | undefined) | undefined

  constructor(
    driver: PageDriver,
    interaction: InteractionService,
    options: PageServiceOptions = {},
  ) {
    this.#driver = driver
    this.#interaction = interaction
    this.#logger = options.logger ?? NOOP_LOGGER
    this.#onProgress = options.onProgress
    this.#navigationTimeoutMs =
      options.navigationTimeoutMs ?? DEFAULT_TIMINGS.navigationTimeoutMs
    this.#getTargetId = options.getTargetId
  }

  /** Navigates to an HTTP(S) URL with optional preset or custom referrer, scrolling, and pacing. */
  async visitUrl(options: VisitUrlOptions): Promise<void> {
    throwIfAborted(options.signal)
    const targetUrl = validateHttpUrl(options.url).toString()
    const referrer = resolveReferrerUrl(options.referrer)
    const repeat = options.repeat ?? 1
    if (!Number.isInteger(repeat) || repeat < 1) {
      throw new SerpKitError({
        code: 'INVALID_INPUT',
        message: 'visitUrl repeat count must be a positive integer',
      })
    }

    const scrollCount = options.scrollCount ?? 3
    const timeoutMs = options.timeoutMs ?? this.#navigationTimeoutMs

    for (let i = 0; i < repeat; i += 1) {
      throwIfAborted(options.signal)
      await this.#emit('direct_link_start', `direct_link_start|${targetUrl}`)

      await this.#driver.goto(targetUrl, {
        timeoutMs,
        waitUntil: options.waitUntil ?? 'load',
        ...(referrer !== undefined ? { referer: referrer } : {}),
      })

      await this.#emit('direct_link_success', `direct_link_success|${targetUrl}`, true)

      if (scrollCount > 0) {
        await this.#interaction.scroll({
          direction: 'random',
          count: scrollCount,
          signal: options.signal,
        })
      }

      if (options.delay !== undefined) {
        await waitInterval(options.delay, options.signal)
      }
    }
  }

  /** Scrolls the current page using `InteractionService.scroll`. */
  async scrollPage(options: ScrollOptions = {}): Promise<void> {
    await this.#interaction.scroll({
      direction: options.direction ?? 'down',
      count: options.count ?? 1,
      amount: options.amount,
      smooth: options.smooth ?? options.speed === 'slow',
      speed: options.speed ?? 'medium',
      signal: options.signal,
    })
  }

  /** Executes patterned scrolling (`random`, `smooth`, `reading`, or `up_down`). */
  async scrollWithType(options: ScrollWithTypeOptions): Promise<void> {
    throwIfAborted(options.signal)
    if (!Number.isInteger(options.count) || options.count < 0) {
      throw new SerpKitError({
        code: 'INVALID_INPUT',
        message: 'scrollWithType count must be a non-negative integer',
      })
    }

    const speed = options.speed ?? 'medium'
    const speedMs = this.#interaction.getScrollSpeedMs(speed)

    if (options.type === 'smooth') {
      await this.#interaction.scroll({
        direction: 'down',
        count: options.count,
        smooth: true,
        speed,
        signal: options.signal,
      })
      return
    }

    for (let i = 0; i < options.count; i += 1) {
      throwIfAborted(options.signal)
      await this.#runScrollIteration(options, speed, speedMs)

      if (i + 1 < options.count) {
        if (options.delayBetween !== undefined) {
          await waitInterval(options.delayBetween, options.signal)
        } else if (speedMs > 0) {
          await sleepAbortable(speedMs, options.signal)
        }
      }
    }
  }

  /** Scrolls immediately to the top of the current page. */
  async scrollToTop(signal?: AbortSignal): Promise<void> {
    throwIfAborted(signal)
    await this.#driver.evaluate<void>('() => { window.scrollTo(0, 0); }')
    await sleepAbortable(200, signal)
  }

  /** Scrolls immediately to the bottom of the current page. */
  async scrollToBottom(signal?: AbortSignal): Promise<void> {
    throwIfAborted(signal)
    await this.#driver.evaluate<void>(
      '() => { window.scrollTo(0, document.body ? document.body.scrollHeight : 0); }',
    )
    await sleepAbortable(200, signal)
  }

  /** Moves the pointer to a random coordinate inside the viewport when viewport bounds exist. */
  async moveMouseRandom(signal?: AbortSignal): Promise<{ readonly x: number; readonly y: number } | null> {
    throwIfAborted(signal)
    if (this.#driver.viewportSize === undefined) {
      return null
    }
    const viewport = await this.#driver.viewportSize()
    if (viewport === null || viewport.width <= 0 || viewport.height <= 0) {
      return null
    }

    const padX = Math.min(50, Math.floor(viewport.width / 4))
    const padY = Math.min(50, Math.floor(viewport.height / 4))
    const x = randomInt(padX, Math.max(padX, viewport.width - padX))
    const y = randomInt(padY, Math.max(padY, viewport.height - padY))

    await this.#interaction.moveMouse(x, y, { signal })
    return { x, y }
  }

  async #runScrollIteration(
    options: ScrollWithTypeOptions,
    speed: 'slow' | 'medium' | 'fast',
    speedMs: number,
  ): Promise<void> {
    if (options.type === 'random') {
      const direction = Math.random() > 0.5 ? 'down' : 'up'
      await this.#interaction.scroll({
        direction,
        count: 1,
        smooth: true,
        speed,
        signal: options.signal,
      })
      return
    }

    if (options.type === 'reading') {
      const scrollUp = Math.random() > 0.8
      await this.#interaction.scroll({
        direction: scrollUp ? 'up' : 'down',
        count: 1,
        amount: scrollUp ? randomInt(50, 150) : randomInt(100, 250),
        smooth: true,
        speed,
        signal: options.signal,
      })
      const pauseMs = options.delayBetween === undefined ? Math.min(speedMs * 2, 400) : 0
      if (pauseMs > 0) {
        await sleepAbortable(pauseMs, options.signal)
      }
      return
    }

    const range = normalizeInterval(options.distanceScreen ?? { from: 1, to: 2 })
    const downCount = Math.max(1, Math.floor(randomFloat(range.min, range.max)))
    const upCount = Math.max(1, Math.floor(downCount * 0.3))
    await this.#interaction.scroll({
      direction: 'down',
      count: downCount,
      smooth: true,
      speed,
      signal: options.signal,
    })
    await this.#interaction.scroll({
      direction: 'up',
      count: upCount,
      smooth: true,
      speed,
      signal: options.signal,
    })
  }

  async #emit(key: string, message: string, success?: boolean): Promise<void> {
    this.#logger.info(message, { action: 'page', key })
    await emitProgress(this.#onProgress, {
      action: 'page',
      key,
      message,
      ...(success !== undefined ? { success } : {}),
      ...(this.#getTargetId !== undefined && this.#getTargetId() !== undefined
        ? { targetId: this.#getTargetId() }
        : {}),
    })
  }
}
