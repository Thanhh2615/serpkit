import type { LoadState } from './driver.js'
import type { Logger, ProgressCallback } from './logger.js'
import type {
  AuthProfileOverride,
  IntervalRange,
  ScrollDirection,
  ScrollSpeed,
  ScrollType,
  SearchProfileOverride,
  TotpProvider,
} from './types.js'

/** Timing and motion bounds for `InteractionService`. */
export interface InteractionConfig {
  readonly minTypingDelayMs?: number | undefined
  readonly maxTypingDelayMs?: number | undefined
  readonly minMouseMoveDurationMs?: number | undefined
  readonly maxMouseMoveDurationMs?: number | undefined
  readonly minScrollAmount?: number | undefined
  readonly maxScrollAmount?: number | undefined
  readonly minActionDelayMs?: number | undefined
  readonly maxActionDelayMs?: number | undefined
}

/** Options for smooth Bezier mouse movement. */
export interface MouseMoveOptions {
  readonly steps?: number | undefined
  readonly addNoise?: boolean | undefined
  readonly durationMs?: number | undefined
  readonly signal?: AbortSignal | undefined
}

/** Options for resilient element clicking. */
export interface ClickOptions {
  readonly timeoutMs?: number | undefined
  readonly retryCount?: number | undefined
  readonly waitAfterClickMs?: number | undefined
  readonly moveFirst?: boolean | undefined
  readonly force?: boolean | undefined
  readonly delayMs?: number | undefined
  readonly doubleClick?: boolean | undefined
  readonly button?: 'left' | 'right' | 'middle' | undefined
  readonly signal?: AbortSignal | undefined
}

/** Options for natural keystroke typing. */
export interface TypingOptions {
  readonly clearBefore?: boolean | undefined
  readonly delayMs?: number | undefined
  readonly simulateTypos?: boolean | undefined
  readonly typoProbability?: number | undefined
  readonly secret?: boolean | undefined
  readonly signal?: AbortSignal | undefined
}

/** Options for locating, focusing, and filling an input element. */
export interface FillOptions extends TypingOptions {
  readonly timeoutMs?: number | undefined
  readonly delayBeforeTypeMs?: number | undefined
  readonly retryCount?: number | undefined
  readonly useNativeFill?: boolean | undefined
}

/** Options for `InteractionService.scroll` and `PageService.scrollPage`. */
export interface ScrollOptions {
  readonly direction?: ScrollDirection | undefined
  readonly count?: number | undefined
  readonly amount?: number | undefined
  readonly smooth?: boolean | undefined
  readonly speed?: ScrollSpeed | undefined
  readonly signal?: AbortSignal | undefined
}

/** Options for `PageService.scrollWithType`. */
export interface ScrollWithTypeOptions {
  readonly count: number
  readonly type: ScrollType
  readonly speed?: ScrollSpeed | undefined
  readonly delayBetween?: IntervalRange | undefined
  readonly distanceScreen?: IntervalRange | undefined
  readonly signal?: AbortSignal | undefined
}

/** Options for `PageService.visitUrl`. */
export interface VisitUrlOptions {
  readonly url: string
  readonly repeat?: number | undefined
  readonly delay?: IntervalRange | undefined
  readonly referrer?: string | undefined
  readonly scrollCount?: number | undefined
  readonly waitUntil?: LoadState | undefined
  readonly timeoutMs?: number | undefined
  readonly signal?: AbortSignal | undefined
}

/** Parameters for building a Google search URL. */
export interface BuildSearchUrlOptions {
  readonly baseUrl?: string | undefined
  readonly keyword: string
  readonly gl?: string | undefined
  readonly hl?: string | undefined
}

/** Options for `SearchService.collectResults`. */
export interface CollectResultsOptions {
  readonly keyword: string
  readonly maxPages?: number | undefined
  readonly gl?: string | undefined
  readonly hl?: string | undefined
  readonly delay?: IntervalRange | undefined
  readonly excludeSponsored?: boolean | undefined
  readonly signal?: AbortSignal | undefined
}

/** Options for `SearchService.searchAndVisit`. */
export interface SearchAndVisitOptions {
  readonly keyword: string
  readonly targetUrl: string
  readonly repeat?: number | undefined
  readonly delay?: IntervalRange | undefined
  readonly maxPages?: number | undefined
  readonly gl?: string | undefined
  readonly hl?: string | undefined
  readonly simulateTypo?: boolean | undefined
  readonly typoPercent?: number | undefined
  readonly typingSpeedMs?: number | undefined
  readonly scrollAfterVisit?: boolean | undefined
  readonly signal?: AbortSignal | undefined
}

/** Options for `SearchService.hoverResults`. */
export interface HoverResultsOptions {
  readonly numResults: number
  readonly timePerResult?: IntervalRange | undefined
  readonly signal?: AbortSignal | undefined
}

/** Options for `AuthService.login`. */
export interface AuthLoginOptions {
  readonly timeoutMs?: number | undefined
  readonly maxRetries?: number | undefined
  readonly entryUrl?: string | undefined
  readonly totpProvider?: TotpProvider | undefined
  readonly signal?: AbortSignal | undefined
}

/** Top-level configuration options for `SerpKit` and `createSerpKit`. */
export interface SerpKitOptions {
  readonly targetId?: string | undefined
  readonly logger?: Logger | undefined
  readonly onProgress?: ProgressCallback | undefined
  readonly searchProfile?: SearchProfileOverride | undefined
  readonly authProfile?: AuthProfileOverride | undefined
  readonly interaction?: InteractionConfig | undefined
  readonly navigationTimeoutMs?: number | undefined
  readonly uiUpdateDelayMs?: number | undefined
  readonly loginTimeoutMs?: number | undefined
  readonly maxAuthRetries?: number | undefined
  readonly totpProvider?: TotpProvider | undefined
}
