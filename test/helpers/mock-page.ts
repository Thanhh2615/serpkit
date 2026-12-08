import type {
  BoundingBox,
  GotoOptions,
  LoadState,
  PageDriver,
  ViewportSize,
} from '../../src/contracts/driver.js'

export interface MockPageConfig {
  readonly initialUrl?: string | undefined
  readonly viewport?: ViewportSize | null | undefined
  readonly visibleSelectors?: readonly string[] | undefined
  readonly clickHandler?: (
    selector: string,
    options?: {
      readonly timeoutMs?: number | undefined
      readonly force?: boolean | undefined
      readonly delayMs?: number | undefined
    },
  ) => void | Promise<void>
  readonly gotoHandler?: (url: string, options?: GotoOptions) => void | Promise<void>
  readonly evaluateHandler?: (script: string, args: readonly unknown[]) => unknown
  readonly fillHandler?: (selector: string, value: string) => void | Promise<void>
  readonly isVisibleHandler?: (selector: string) => boolean | Promise<boolean>
}

export class MockPageDriver implements PageDriver {
  currentUrl: string
  viewport: ViewportSize | null
  readonly visibleSelectors: Set<string>
  readonly counts = new Map<string, number>()
  readonly boxes = new Map<string, BoundingBox | null>()
  readonly texts = new Map<string, string>()
  readonly attributes = new Map<string, Record<string, string>>()

  readonly gotos: Array<{ readonly url: string; readonly options?: GotoOptions | undefined }> = []
  readonly clicks: Array<{
    readonly selector: string
    readonly options?: {
      readonly timeoutMs?: number | undefined
      readonly force?: boolean | undefined
      readonly delayMs?: number | undefined
    } | undefined
  }> = []
  readonly fills: Array<{ readonly selector: string; readonly value: string }> = []
  readonly focuses: string[] = []
  readonly mouseMoves: Array<{ readonly x: number; readonly y: number; readonly steps?: number | undefined }> = []
  readonly mouseClicks: Array<{
    readonly x: number
    readonly y: number
    readonly button?: string | undefined
    readonly clickCount?: number | undefined
  }> = []
  readonly wheels: Array<{ readonly deltaX: number; readonly deltaY: number }> = []
  readonly keyTypes: Array<{ readonly text: string; readonly delayMs?: number | undefined }> = []
  readonly keyPresses: string[] = []
  readonly evaluations: Array<{ readonly script: string; readonly args: readonly unknown[] }> = []
  readonly loadWaits: LoadState[] = []
  goBackCount = 0

  #clickHandler?: MockPageConfig['clickHandler']
  #gotoHandler?: MockPageConfig['gotoHandler']
  #evaluateHandler?: MockPageConfig['evaluateHandler']
  #fillHandler?: MockPageConfig['fillHandler']
  #isVisibleHandler?: MockPageConfig['isVisibleHandler']

  constructor(config: MockPageConfig = {}) {
    this.currentUrl = config.initialUrl ?? 'https://www.google.com/'
    this.viewport = config.viewport === undefined ? { width: 1280, height: 720 } : config.viewport
    this.visibleSelectors = new Set(config.visibleSelectors ?? [])
    this.#clickHandler = config.clickHandler
    this.#gotoHandler = config.gotoHandler
    this.#evaluateHandler = config.evaluateHandler
    this.#fillHandler = config.fillHandler
    this.#isVisibleHandler = config.isVisibleHandler
  }

  url(): string {
    return this.currentUrl
  }

  async goto(url: string, options?: GotoOptions): Promise<void> {
    this.gotos.push({ url, options })
    this.currentUrl = url
    if (this.#gotoHandler !== undefined) {
      await this.#gotoHandler(url, options)
    }
  }

  async evaluate<T, A extends readonly unknown[] = readonly unknown[]>(
    script: string,
    args?: A,
  ): Promise<T> {
    const resolvedArgs: readonly unknown[] = args ?? []
    this.evaluations.push({ script, args: resolvedArgs })
    if (this.#evaluateHandler !== undefined) {
      return (await this.#evaluateHandler(script, resolvedArgs)) as T
    }
    return null as T
  }

  async waitForLoadState(state: LoadState = 'load'): Promise<void> {
    this.loadWaits.push(state)
  }

  async goBack(): Promise<void> {
    this.goBackCount += 1
  }

  viewportSize(): ViewportSize | null {
    return this.viewport
  }

  async isVisible(selector: string): Promise<boolean> {
    if (this.#isVisibleHandler !== undefined) {
      return await this.#isVisibleHandler(selector)
    }
    return this.visibleSelectors.has(selector)
  }

  async count(selector: string): Promise<number> {
    const explicit = this.counts.get(selector)
    if (explicit !== undefined) {
      return explicit
    }
    return (await this.isVisible(selector)) ? 1 : 0
  }

  async click(
    selector: string,
    options?: {
      readonly timeoutMs?: number | undefined
      readonly force?: boolean | undefined
      readonly delayMs?: number | undefined
    },
  ): Promise<void> {
    this.clicks.push({ selector, options })
    if (this.#clickHandler !== undefined) {
      await this.#clickHandler(selector, options)
      return
    }
    if (!this.visibleSelectors.has(selector)) {
      throw new Error(`Selector not visible: ${selector}`)
    }
  }

  async fill(selector: string, value: string): Promise<void> {
    this.fills.push({ selector, value })
    if (this.#fillHandler !== undefined) {
      await this.#fillHandler(selector, value)
    }
  }

  async focus(selector: string): Promise<void> {
    this.focuses.push(selector)
  }

  async boundingBox(selector: string): Promise<BoundingBox | null> {
    if (this.boxes.has(selector)) {
      return this.boxes.get(selector) ?? null
    }
    return (await this.isVisible(selector)) ? { x: 100, y: 120, width: 120, height: 32 } : null
  }

  async scrollIntoView(): Promise<void> {}

  async textContent(selector: string): Promise<string | null> {
    return this.texts.get(selector) ?? null
  }

  async getAttribute(selector: string, name: string): Promise<string | null> {
    return this.attributes.get(selector)?.[name] ?? null
  }

  readonly mouse = {
    move: async (
      x: number,
      y: number,
      options?: { readonly steps?: number | undefined },
    ): Promise<void> => {
      this.mouseMoves.push({ x, y, steps: options?.steps })
    },
    click: async (
      x: number,
      y: number,
      options?: {
        readonly button?: 'left' | 'right' | 'middle' | undefined
        readonly clickCount?: number | undefined
      },
    ): Promise<void> => {
      this.mouseClicks.push({ x, y, button: options?.button, clickCount: options?.clickCount })
    },
    wheel: async (deltaX: number, deltaY: number): Promise<void> => {
      this.wheels.push({ deltaX, deltaY })
    },
  }

  readonly keyboard = {
    type: async (text: string, options?: { readonly delayMs?: number | undefined }): Promise<void> => {
      this.keyTypes.push({ text, delayMs: options?.delayMs })
    },
    press: async (key: string): Promise<void> => {
      this.keyPresses.push(key)
    },
  }

  toMinimalDriver(): PageDriver {
    return {
      url: () => this.url(),
      goto: (url, opts) => this.goto(url, opts),
      evaluate: (script, args) => this.evaluate(script, args),
    }
  }
}
