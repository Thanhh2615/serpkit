/** Supported page load lifecycle states for navigation and load checks. */
export type LoadState = 'load' | 'domcontentloaded' | 'networkidle' | 'commit'

/** Viewport dimensions in CSS pixels. */
export interface ViewportSize {
  readonly width: number
  readonly height: number
}

/** Element bounding rectangle in CSS pixels relative to the viewport. */
export interface BoundingBox {
  readonly x: number
  readonly y: number
  readonly width: number
  readonly height: number
}

/** Options for navigating to a URL via `PageDriver.goto`. */
export interface GotoOptions {
  readonly timeoutMs?: number | undefined
  readonly waitUntil?: LoadState | undefined
  readonly referer?: string | undefined
}

/** Low-level pointer actions exposed by a browser driver. */
export interface MouseDriver {
  move(x: number, y: number, options?: { readonly steps?: number | undefined }): Promise<void>
  click(
    x: number,
    y: number,
    options?: {
      readonly button?: 'left' | 'right' | 'middle' | undefined
      readonly clickCount?: number | undefined
      readonly delayMs?: number | undefined
    },
  ): Promise<void>
  wheel(deltaX: number, deltaY: number): Promise<void>
}

/** Low-level keyboard actions exposed by a browser driver. */
export interface KeyboardDriver {
  type(text: string, options?: { readonly delayMs?: number | undefined }): Promise<void>
  press(key: string, options?: { readonly delayMs?: number | undefined }): Promise<void>
  down?(key: string): Promise<void>
  up?(key: string): Promise<void>
}

/**
 * Minimal browser-engine-agnostic page driver seam.
 * Root `serpkit` depends solely on this contract so Playwright, Electron, CDP,
 * or offline test fakes can power all services without coupling to browser SDKs.
 */
export interface PageDriver {
  url(): string | Promise<string>
  goto(url: string, options?: GotoOptions): Promise<void>
  evaluate<T, A extends readonly unknown[] = readonly unknown[]>(
    script: string,
    args?: A,
  ): Promise<T>
  waitForLoadState?(
    state?: Exclude<LoadState, 'commit'>,
    options?: { readonly timeoutMs?: number | undefined },
  ): Promise<void>
  goBack?(options?: {
    readonly timeoutMs?: number | undefined
    readonly waitUntil?: LoadState | undefined
  }): Promise<void>
  viewportSize?(): ViewportSize | null | Promise<ViewportSize | null>
  isVisible?(
    selector: string,
    options?: { readonly timeoutMs?: number | undefined },
  ): Promise<boolean>
  count?(selector: string): Promise<number>
  click?(
    selector: string,
    options?: {
      readonly timeoutMs?: number | undefined
      readonly force?: boolean | undefined
      readonly delayMs?: number | undefined
    },
  ): Promise<void>
  fill?(
    selector: string,
    value: string,
    options?: { readonly timeoutMs?: number | undefined },
  ): Promise<void>
  focus?(
    selector: string,
    options?: { readonly timeoutMs?: number | undefined },
  ): Promise<void>
  boundingBox?(
    selector: string,
    options?: { readonly timeoutMs?: number | undefined },
  ): Promise<BoundingBox | null>
  scrollIntoView?(
    selector: string,
    options?: { readonly timeoutMs?: number | undefined },
  ): Promise<void>
  textContent?(
    selector: string,
    options?: { readonly timeoutMs?: number | undefined },
  ): Promise<string | null>
  getAttribute?(
    selector: string,
    name: string,
    options?: { readonly timeoutMs?: number | undefined },
  ): Promise<string | null>
  readonly mouse?: MouseDriver | undefined
  readonly keyboard?: KeyboardDriver | undefined
}
