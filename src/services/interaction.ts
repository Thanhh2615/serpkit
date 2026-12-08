import type { PageDriver } from '../contracts/driver.js'
import { NOOP_LOGGER, emitProgress } from '../contracts/logger.js'
import type { Logger, ProgressCallback } from '../contracts/logger.js'
import type {
  ClickOptions,
  FillOptions,
  InteractionConfig,
  MouseMoveOptions,
  ScrollOptions,
  TypingOptions,
} from '../contracts/options.js'
import type { ScrollSpeed } from '../contracts/types.js'
import { randomInt, sleepAbortable, throwIfAborted } from '../utils/interval.js'
import { isXPathSelector } from '../utils/url.js'
import {
  DOM_GET_TEXT_BODY,
  DOM_SET_VALUE_BODY,
  buildBezierPath,
  buildDomScript,
  checkSelectorVisible,
  clearDriverElementBeforeType,
  clickWithStrategies,
  focusDriverElement,
  getDriverBoundingBox,
  scrollDriverElementIntoView,
} from './dom-scripts.js'

interface ResolvedInteractionConfig {
  readonly minTypingDelayMs: number
  readonly maxTypingDelayMs: number
  readonly minMouseMoveDurationMs: number
  readonly maxMouseMoveDurationMs: number
  readonly minScrollAmount: number
  readonly maxScrollAmount: number
  readonly minActionDelayMs: number
  readonly maxActionDelayMs: number
}

const DEFAULT_INTERACTION_CONFIG: ResolvedInteractionConfig = {
  minTypingDelayMs: 50,
  maxTypingDelayMs: 150,
  minMouseMoveDurationMs: 200,
  maxMouseMoveDurationMs: 600,
  minScrollAmount: 100,
  maxScrollAmount: 400,
  minActionDelayMs: 500,
  maxActionDelayMs: 2000,
}

export interface ServiceContextHooks {
  readonly actionName?: string | undefined
  readonly logger?: Logger | undefined
  readonly onProgress?: ProgressCallback | undefined
  readonly getTargetId?: (() => string | undefined) | undefined
}

function resolveInteractionConfig(config: InteractionConfig): ResolvedInteractionConfig {
  return {
    minTypingDelayMs: config.minTypingDelayMs ?? DEFAULT_INTERACTION_CONFIG.minTypingDelayMs,
    maxTypingDelayMs: config.maxTypingDelayMs ?? DEFAULT_INTERACTION_CONFIG.maxTypingDelayMs,
    minMouseMoveDurationMs:
      config.minMouseMoveDurationMs ?? DEFAULT_INTERACTION_CONFIG.minMouseMoveDurationMs,
    maxMouseMoveDurationMs:
      config.maxMouseMoveDurationMs ?? DEFAULT_INTERACTION_CONFIG.maxMouseMoveDurationMs,
    minScrollAmount: config.minScrollAmount ?? DEFAULT_INTERACTION_CONFIG.minScrollAmount,
    maxScrollAmount: config.maxScrollAmount ?? DEFAULT_INTERACTION_CONFIG.maxScrollAmount,
    minActionDelayMs: config.minActionDelayMs ?? DEFAULT_INTERACTION_CONFIG.minActionDelayMs,
    maxActionDelayMs: config.maxActionDelayMs ?? DEFAULT_INTERACTION_CONFIG.maxActionDelayMs,
  }
}

function normalizeSelectors(selectors: string | readonly string[]): readonly string[] {
  const list = typeof selectors === 'string' ? [selectors] : selectors
  return list.map((s) => s.trim()).filter((s) => s.length > 0)
}

/** Provides human-paced mouse, keyboard, scroll, and CSS/XPath DOM interaction primitives. */
export class InteractionService {
  readonly #driver: PageDriver
  readonly #config: ResolvedInteractionConfig
  readonly #logger: Logger
  readonly #onProgress: ProgressCallback | undefined
  readonly #actionName: string
  readonly #getTargetId: (() => string | undefined) | undefined
  #pointer: { x: number; y: number } = { x: 0, y: 0 }

  constructor(
    driver: PageDriver,
    config: InteractionConfig = {},
    hooks: ServiceContextHooks = {},
  ) {
    this.#driver = driver
    this.#config = resolveInteractionConfig(config)
    this.#logger = hooks.logger ?? NOOP_LOGGER
    this.#onProgress = hooks.onProgress
    this.#actionName = hooks.actionName ?? 'interaction'
    this.#getTargetId = hooks.getTargetId
  }

  /** Maps a scroll speed preset to its inter-step delay in milliseconds. */
  getScrollSpeedMs(speed: ScrollSpeed = 'medium'): number {
    switch (speed) {
      case 'slow':
        return 150
      case 'fast':
        return 30
      case 'medium':
      default:
        return 80
    }
  }

  /** Checks element visibility across CSS and XPath selectors, polling up to `timeoutMs` when positive. */
  async findVisibleSelector(
    selectors: string | readonly string[],
    options: {
      readonly timeoutMs?: number | undefined
      readonly retryCount?: number | undefined
      readonly signal?: AbortSignal | undefined
    } = {},
  ): Promise<string | null> {
    const list = normalizeSelectors(selectors)
    if (list.length === 0) {
      return null
    }

    const timeoutMs = Math.max(0, options.timeoutMs ?? 0)
    const retries = Math.max(0, options.retryCount ?? 0)
    const deadline = timeoutMs > 0 ? Date.now() + timeoutMs : 0

    for (let attempt = 0; attempt <= retries || (deadline > 0 && Date.now() < deadline); attempt += 1) {
      throwIfAborted(options.signal)
      for (const selector of list) {
        throwIfAborted(options.signal)
        if (await checkSelectorVisible(this.#driver, selector)) {
          return selector
        }
      }

      if (deadline > 0) {
        const remaining = deadline - Date.now()
        if (remaining <= 0) {
          break
        }
        await sleepAbortable(Math.min(80, remaining), options.signal)
      } else if (attempt < retries) {
        await sleepAbortable(250, options.signal)
      }
    }

    return null
  }

  /** Returns true when at least one selector matches a visible element. */
  async exists(
    selectors: string | readonly string[],
    options: { readonly timeoutMs?: number | undefined; readonly signal?: AbortSignal | undefined } = {},
  ): Promise<boolean> {
    return (await this.findVisibleSelector(selectors, options)) !== null
  }

  /** Moves the pointer along a cubic Bezier curve from the internal `#pointer` state to `(targetX, targetY)`. */
  async moveMouse(
    targetX: number,
    targetY: number,
    options: MouseMoveOptions = {},
  ): Promise<void> {
    throwIfAborted(options.signal)
    const steps = Math.max(1, Math.round(options.steps ?? randomInt(16, 32)))
    const durationMs =
      options.durationMs ??
      randomInt(this.#config.minMouseMoveDurationMs, this.#config.maxMouseMoveDurationMs)
    const path = buildBezierPath(
      this.#pointer.x,
      this.#pointer.y,
      targetX,
      targetY,
      steps,
      options.addNoise ?? true,
    )

    const stepDelayMs = durationMs > 0 ? Math.max(0, Math.floor(durationMs / steps)) : 0
    for (const point of path) {
      throwIfAborted(options.signal)
      if (this.#driver.mouse !== undefined) {
        await this.#driver.mouse.move(point.x, point.y)
      }
      if (stepDelayMs > 0) {
        await sleepAbortable(stepDelayMs, options.signal)
      }
    }

    this.#pointer = { x: targetX, y: targetY }
  }

  /** Moves the pointer smoothly to the center of the first matching element. */
  async moveToElement(selector: string, options: MouseMoveOptions = {}): Promise<boolean> {
    throwIfAborted(options.signal)
    const box = await getDriverBoundingBox(this.#driver, selector)
    if (box === null) {
      return false
    }
    const targetX = box.x + box.width / 2 + randomInt(-4, 4)
    const targetY = box.y + box.height / 2 + randomInt(-4, 4)
    await this.moveMouse(targetX, targetY, options)
    return true
  }

  /** Clicks the first visible selector using native click, force click, pointer click, and DOM click fallbacks. */
  async click(
    selectors: string | readonly string[],
    options: ClickOptions = {},
  ): Promise<boolean> {
    throwIfAborted(options.signal)
    const selector = await this.findVisibleSelector(selectors, {
      timeoutMs: 0,
      retryCount: options.retryCount ?? 1,
      signal: options.signal,
    })

    if (selector === null) {
      await this.#emit('click_failed', 'click_failed|selector_not_found', false)
      return false
    }

    await scrollDriverElementIntoView(this.#driver, selector)
    if (options.moveFirst ?? true) {
      await this.moveToElement(selector, { signal: options.signal })
    }

    const clicked = await clickWithStrategies(this.#driver, selector, options)
    if (!clicked) {
      await this.#emit('click_failed', `click_failed|${selector}`, false)
      return false
    }

    await this.#emit('click_success', `click_success|${selector}`, true)
    const waitAfterClickMs = options.waitAfterClickMs ?? 0
    if (waitAfterClickMs > 0) {
      await sleepAbortable(waitAfterClickMs, options.signal)
    }
    return true
  }

  /** Locates an input element and populates it naturally (or natively) without toggling password types or logging values. */
  async fill(
    selectors: string | readonly string[],
    value: string,
    options: FillOptions = {},
  ): Promise<boolean> {
    throwIfAborted(options.signal)
    const selector = await this.findVisibleSelector(selectors, {
      timeoutMs: 0,
      retryCount: options.retryCount ?? 0,
      signal: options.signal,
    })
    if (selector === null) {
      await this.#emit('fill_not_found', 'fill_not_found', false)
      return false
    }

    await focusDriverElement(this.#driver, selector, options.timeoutMs)

    const delayBeforeTypeMs = options.delayBeforeTypeMs ?? 150
    if (delayBeforeTypeMs > 0) {
      await sleepAbortable(delayBeforeTypeMs, options.signal)
    }

    if (options.useNativeFill === true && this.#driver.fill !== undefined) {
      await this.#driver.fill(selector, value, { timeoutMs: options.timeoutMs })
      await this.#emit('input_filled', `input_filled|${selector}`, true)
      return true
    }

    const clearBefore = options.clearBefore ?? true
    if (this.#driver.keyboard !== undefined) {
      if (clearBefore) {
        await clearDriverElementBeforeType(this.#driver, selector, options.signal)
      }
      await this.type(value, { ...options, clearBefore: false })
      await this.#emit('input_filled', `input_filled|${selector}`, true)
      return true
    }

    if (this.#driver.fill !== undefined) {
      await this.#driver.fill(selector, value, { timeoutMs: options.timeoutMs })
      await this.#emit('input_filled', `input_filled|${selector}`, true)
      return true
    }

    const domSet = await this.#driver.evaluate<boolean, [string, string, boolean]>(
      buildDomScript(isXPathSelector(selector), 'sel, val, shouldClear', DOM_SET_VALUE_BODY),
      [selector, value, clearBefore],
    )
    const ok = domSet === true
    await this.#emit(
      ok ? 'input_filled' : 'input_fill_failed',
      `${ok ? 'input_filled' : 'input_fill_failed'}|${selector}`,
      ok,
    )
    return ok
  }

  /** Types text keystroke-by-keystroke with human-paced delays and optional typo simulation (disabled for secrets). */
  async type(text: string, options: TypingOptions = {}): Promise<void> {
    throwIfAborted(options.signal)
    const keyboard = this.#driver.keyboard
    if (keyboard === undefined) {
      return
    }

    if (options.clearBefore === true) {
      await keyboard.press('Control+a')
      await keyboard.press('Backspace')
    }

    const allowTypos = options.simulateTypos === true && options.secret !== true
    const typoProbability = options.typoProbability ?? 0.02

    for (const char of text) {
      throwIfAborted(options.signal)
      if (allowTypos && Math.random() < typoProbability) {
        const charCode = char.charCodeAt(0)
        if (charCode >= 0x21 && charCode <= 0x7e) {
          const offset = charCode === 0x21 ? 1 : charCode === 0x7e ? -1 : Math.random() > 0.5 ? 1 : -1
          const wrongChar = String.fromCharCode(charCode + offset)
          await keyboard.type(wrongChar)
          await sleepAbortable(randomInt(40, 120), options.signal)
          await keyboard.press('Backspace')
        }
      }

      await keyboard.type(char)
      const delayMs = this.#resolveCharDelayMs(char, options.delayMs)
      if (delayMs > 0) {
        await sleepAbortable(delayMs, options.signal)
      }
    }
  }

  /** Performs smooth or direct wheel scrolling with `AbortSignal` support and DOM fallback. */
  async scroll(options: ScrollOptions = {}): Promise<void> {
    throwIfAborted(options.signal)
    const count = Math.max(0, Math.round(options.count ?? 1))
    const directionMode = options.direction ?? 'down'
    const smooth = options.smooth ?? true
    const speedDelayMs = this.getScrollSpeedMs(options.speed)

    for (let i = 0; i < count; i += 1) {
      throwIfAborted(options.signal)
      const amount =
        options.amount ?? randomInt(this.#config.minScrollAmount, this.#config.maxScrollAmount)
      const sign =
        directionMode === 'random'
          ? Math.random() > 0.5
            ? 1
            : -1
          : directionMode === 'up'
            ? -1
            : 1
      await this.#dispatchScrollDelta(sign * Math.abs(amount), smooth, options.signal)
      if (i + 1 < count && speedDelayMs > 0) {
        await sleepAbortable(speedDelayMs, options.signal)
      }
    }
  }

  /** Scrolls the target element into view using driver hook or DOM evaluation fallback. */
  async scrollToElement(selector: string, signal?: AbortSignal): Promise<boolean> {
    throwIfAborted(signal)
    return await scrollDriverElementIntoView(this.#driver, selector)
  }

  /** Reads trimmed visible text from the first matching CSS or XPath selector without stalling on absent elements. */
  async getText(selectors: string | readonly string[]): Promise<string | null> {
    for (const selector of normalizeSelectors(selectors)) {
      if (this.#driver.count !== undefined) {
        try {
          if ((await this.#driver.count(selector)) === 0) {
            continue
          }
        } catch {
          continue
        }
      }

      if (this.#driver.textContent !== undefined && !isXPathSelector(selector)) {
        try {
          const text = await this.#driver.textContent(selector, { timeoutMs: 100 })
          const trimmed = text?.trim()
          if (trimmed !== undefined && trimmed.length > 0) {
            return trimmed
          }
        } catch {
          // Skip missing or non-readable element
        }
        continue
      }

      try {
        const text = await this.#driver.evaluate<string | null, [string]>(
          buildDomScript(isXPathSelector(selector), 'sel', DOM_GET_TEXT_BODY, 'null'),
          [selector],
        )
        if (typeof text === 'string' && text.length > 0) {
          return text
        }
      } catch {
        continue
      }
    }
    return null
  }

  async #dispatchScrollDelta(
    deltaY: number,
    smooth: boolean,
    signal?: AbortSignal,
  ): Promise<void> {
    const steps = smooth ? randomInt(4, 8) : 1
    const stepDelta = deltaY / steps

    for (let i = 0; i < steps; i += 1) {
      throwIfAborted(signal)
      if (this.#driver.mouse !== undefined) {
        await this.#driver.mouse.wheel(0, stepDelta)
      } else {
        await this.#driver.evaluate<void, [number]>(
          '(dy) => { window.scrollBy(0, dy); }',
          [stepDelta],
        )
      }
      if (smooth && i + 1 < steps) {
        await sleepAbortable(randomInt(15, 35), signal)
      }
    }
  }

  #resolveCharDelayMs(char: string, overrideDelayMs?: number): number {
    if (overrideDelayMs !== undefined) {
      return Math.max(0, overrideDelayMs)
    }
    if (char === ' ') {
      return randomInt(60, 160)
    }
    if ('.!?'.includes(char)) {
      return randomInt(100, 260)
    }
    if (',;:'.includes(char)) {
      return randomInt(80, 180)
    }
    return randomInt(this.#config.minTypingDelayMs, this.#config.maxTypingDelayMs)
  }

  async #emit(key: string, message: string, success?: boolean): Promise<void> {
    this.#logger.debug(message, { action: this.#actionName, key })
    await emitProgress(this.#onProgress, {
      action: this.#actionName,
      key,
      message,
      ...(success !== undefined ? { success } : {}),
      ...(this.#getTargetId !== undefined && this.#getTargetId() !== undefined
        ? { targetId: this.#getTargetId() }
        : {}),
    })
  }
}
