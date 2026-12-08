import type { Page } from 'playwright-core'
import type {
  BoundingBox,
  GotoOptions,
  LoadState,
  PageDriver,
  ViewportSize,
} from '../contracts/driver.js'

export type {
  BoundingBox,
  GotoOptions,
  LoadState,
  PageDriver,
  ViewportSize,
} from '../contracts/driver.js'

/**
 * Wraps a Playwright `Page` into a `serpkit`-compatible `PageDriver`.
 * Isolated under `serpkit/playwright` so the core package carries zero `playwright-core` imports.
 */
export function createPlaywrightDriver(page: Page): PageDriver {
  return {
    url: (): string => page.url(),

    goto: async (url: string, options?: GotoOptions): Promise<void> => {
      await page.goto(url, {
        ...(options?.timeoutMs !== undefined ? { timeout: options.timeoutMs } : {}),
        ...(options?.waitUntil !== undefined ? { waitUntil: options.waitUntil } : {}),
        ...(options?.referer !== undefined ? { referer: options.referer } : {}),
      })
    },

    evaluate: async <T, A extends readonly unknown[] = readonly unknown[]>(
      script: string,
      args?: A,
    ): Promise<T> => {
      const payload = { s: script, a: args ?? [] }
      return await page.evaluate(({ s, a }) => {
        const fn = (0, eval)(s)
        if (typeof fn === 'function') {
          return fn(...a) as T
        }
        return fn as T
      }, payload)
    },

    waitForLoadState: async (
      state?: Exclude<LoadState, 'commit'>,
      options?: { readonly timeoutMs?: number | undefined },
    ): Promise<void> => {
      await page.waitForLoadState(
        state,
        options?.timeoutMs !== undefined ? { timeout: options.timeoutMs } : undefined,
      )
    },

    goBack: async (options?: {
      readonly timeoutMs?: number | undefined
      readonly waitUntil?: LoadState | undefined
    }): Promise<void> => {
      await page.goBack({
        ...(options?.timeoutMs !== undefined ? { timeout: options.timeoutMs } : {}),
        ...(options?.waitUntil !== undefined ? { waitUntil: options.waitUntil } : {}),
      })
    },

    viewportSize: (): ViewportSize | null => page.viewportSize(),

    isVisible: async (
      selector: string,
      options?: { readonly timeoutMs?: number | undefined },
    ): Promise<boolean> =>
      await page
        .locator(selector)
        .first()
        .isVisible(options?.timeoutMs !== undefined ? { timeout: options.timeoutMs } : undefined),

    count: async (selector: string): Promise<number> => await page.locator(selector).count(),

    click: async (
      selector: string,
      options?: {
        readonly timeoutMs?: number | undefined
        readonly force?: boolean | undefined
        readonly delayMs?: number | undefined
      },
    ): Promise<void> => {
      await page
        .locator(selector)
        .first()
        .click({
          ...(options?.timeoutMs !== undefined ? { timeout: options.timeoutMs } : {}),
          ...(options?.force !== undefined ? { force: options.force } : {}),
          ...(options?.delayMs !== undefined ? { delay: options.delayMs } : {}),
        })
    },

    fill: async (
      selector: string,
      value: string,
      options?: { readonly timeoutMs?: number | undefined },
    ): Promise<void> => {
      await page
        .locator(selector)
        .first()
        .fill(value, options?.timeoutMs !== undefined ? { timeout: options.timeoutMs } : undefined)
    },

    focus: async (
      selector: string,
      options?: { readonly timeoutMs?: number | undefined },
    ): Promise<void> => {
      await page
        .locator(selector)
        .first()
        .focus({ timeout: options?.timeoutMs ?? 1000 })
    },

    boundingBox: async (
      selector: string,
      options?: { readonly timeoutMs?: number | undefined },
    ): Promise<BoundingBox | null> => {
      const locator = page.locator(selector)
      if ((await locator.count()) === 0) {
        return null
      }
      return await locator.first().boundingBox({ timeout: options?.timeoutMs ?? 250 })
    },

    scrollIntoView: async (
      selector: string,
      options?: { readonly timeoutMs?: number | undefined },
    ): Promise<void> => {
      await page
        .locator(selector)
        .first()
        .scrollIntoViewIfNeeded({ timeout: options?.timeoutMs ?? 1000 })
    },

    textContent: async (
      selector: string,
      options?: { readonly timeoutMs?: number | undefined },
    ): Promise<string | null> => {
      const locator = page.locator(selector)
      if ((await locator.count()) === 0) {
        return null
      }
      return await locator.first().textContent({ timeout: options?.timeoutMs ?? 250 })
    },

    getAttribute: async (
      selector: string,
      name: string,
      options?: { readonly timeoutMs?: number | undefined },
    ): Promise<string | null> => {
      const locator = page.locator(selector)
      if ((await locator.count()) === 0) {
        return null
      }
      return await locator.first().getAttribute(name, { timeout: options?.timeoutMs ?? 250 })
    },

    mouse: {
      move: async (
        x: number,
        y: number,
        options?: { readonly steps?: number | undefined },
      ): Promise<void> => {
        await page.mouse.move(
          x,
          y,
          options?.steps !== undefined ? { steps: options.steps } : undefined,
        )
      },
      click: async (
        x: number,
        y: number,
        options?: {
          readonly button?: 'left' | 'right' | 'middle' | undefined
          readonly clickCount?: number | undefined
          readonly delayMs?: number | undefined
        },
      ): Promise<void> => {
        await page.mouse.click(x, y, {
          ...(options?.button !== undefined ? { button: options.button } : {}),
          ...(options?.clickCount !== undefined ? { clickCount: options.clickCount } : {}),
          ...(options?.delayMs !== undefined ? { delay: options.delayMs } : {}),
        })
      },
      wheel: async (deltaX: number, deltaY: number): Promise<void> => {
        await page.mouse.wheel(deltaX, deltaY)
      },
    },

    keyboard: {
      type: async (
        text: string,
        options?: { readonly delayMs?: number | undefined },
      ): Promise<void> => {
        await page.keyboard.type(
          text,
          options?.delayMs !== undefined ? { delay: options.delayMs } : undefined,
        )
      },
      press: async (
        key: string,
        options?: { readonly delayMs?: number | undefined },
      ): Promise<void> => {
        await page.keyboard.press(
          key,
          options?.delayMs !== undefined ? { delay: options.delayMs } : undefined,
        )
      },
      down: async (key: string): Promise<void> => {
        await page.keyboard.down(key)
      },
      up: async (key: string): Promise<void> => {
        await page.keyboard.up(key)
      },
    },
  }
}
