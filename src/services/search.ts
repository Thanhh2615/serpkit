import type { PageDriver } from '../contracts/driver.js'
import { NOOP_LOGGER, emitProgress } from '../contracts/logger.js'
import type { Logger, ProgressCallback } from '../contracts/logger.js'
import type {
  BuildSearchUrlOptions,
  CollectResultsOptions,
  HoverResultsOptions,
  SearchAndVisitOptions,
} from '../contracts/options.js'
import type {
  SearchProfile,
  SearchProfileOverride,
  SearchResult,
  SearchVisitResult,
} from '../contracts/types.js'
import { SerpKitError, isSerpKitError } from '../errors.js'
import { DEFAULT_TIMINGS, mergeSearchProfile } from '../profiles/defaults.js'
import { randomInt, sleepAbortable, throwIfAborted, waitInterval } from '../utils/interval.js'
import { buildSearchUrl, escapeCssAttrValue, isCaptchaUrl, validateHttpUrl } from '../utils/url.js'
import type { InteractionService, ServiceContextHooks } from './interaction.js'
import type { PageService } from './page.js'
import {
  EXTRACT_CANDIDATE_LINKS_SCRIPT,
  EXTRACT_RESULTS_SCRIPT,
  normalizeExtractedResults,
  selectMatchingHref,
} from './search-parser.js'
import type { RawExtractedResult } from './search-parser.js'

export interface SearchServiceOptions extends ServiceContextHooks {
  readonly profile?: SearchProfileOverride | undefined
  readonly navigationTimeoutMs?: number | undefined
  readonly uiUpdateDelayMs?: number | undefined
}

/** Provides configurable Google Search navigation, organic SERP extraction, and target link visiting. */
export class SearchService {
  readonly #driver: PageDriver
  readonly #interaction: InteractionService
  readonly #page: PageService
  readonly #profile: SearchProfile
  readonly #logger: Logger
  readonly #onProgress: ProgressCallback | undefined
  readonly #navigationTimeoutMs: number
  readonly #uiUpdateDelayMs: number
  readonly #getTargetId: (() => string | undefined) | undefined

  constructor(
    driver: PageDriver,
    interaction: InteractionService,
    page: PageService,
    options: SearchServiceOptions = {},
  ) {
    this.#driver = driver
    this.#interaction = interaction
    this.#page = page
    this.#profile = mergeSearchProfile(options.profile)
    this.#logger = options.logger ?? NOOP_LOGGER
    this.#onProgress = options.onProgress
    this.#navigationTimeoutMs =
      options.navigationTimeoutMs ?? DEFAULT_TIMINGS.navigationTimeoutMs
    this.#uiUpdateDelayMs = options.uiUpdateDelayMs ?? DEFAULT_TIMINGS.uiUpdateDelayMs
    this.#getTargetId = options.getTargetId
  }

  /** Builds an encoded Google Search URL using the configured profile `baseUrl`. */
  buildSearchUrl(options: BuildSearchUrlOptions): string {
    return buildSearchUrl({
      baseUrl: options.baseUrl ?? this.#profile.baseUrl,
      keyword: options.keyword,
      gl: options.gl,
      hl: options.hl,
    })
  }

  /** Navigates to the configured search homepage with optional encoded `gl` and `hl` parameters. */
  async gotoGoogle(
    options: { readonly gl?: string | undefined; readonly hl?: string | undefined; readonly signal?: AbortSignal | undefined } = {},
  ): Promise<void> {
    throwIfAborted(options.signal)
    const url = validateHttpUrl(this.#profile.baseUrl)
    const gl = options.gl?.trim().toLowerCase()
    if (gl !== undefined && gl.length > 0) {
      url.searchParams.set('gl', gl)
    }
    const hl = options.hl?.trim()
    if (hl !== undefined && hl.length > 0) {
      url.searchParams.set('hl', hl)
    }

    await this.#driver.goto(url.toString(), { timeoutMs: this.#navigationTimeoutMs })
    if (this.#uiUpdateDelayMs > 0) {
      await sleepAbortable(this.#uiUpdateDelayMs, options.signal)
    }
  }

  /** Immediately detects whether the current URL or DOM shows a `/sorry` or CAPTCHA gate. */
  async isCaptchaDetected(signal?: AbortSignal): Promise<boolean> {
    throwIfAborted(signal)
    const currentUrl = await this.#driver.url()
    if (isCaptchaUrl(currentUrl, this.#profile.sorryMarkers)) {
      return true
    }
    return await this.#interaction.exists(this.#profile.captchaSelectors, {
      timeoutMs: 0,
      signal,
    })
  }

  /** Advances to the next SERP page when a configured next-page button is visible. */
  async goToNextPage(signal?: AbortSignal): Promise<boolean> {
    throwIfAborted(signal)
    const clicked = await this.#interaction.click(this.#profile.nextPageButton, {
      waitAfterClickMs: this.#uiUpdateDelayMs,
      signal,
    })
    if (!clicked) {
      return false
    }
    if (this.#driver.waitForLoadState !== undefined) {
      await this.#driver
        .waitForLoadState('domcontentloaded', { timeoutMs: this.#navigationTimeoutMs })
        .catch(() => {})
    }
    return true
  }

  /** Navigates back to the previous SERP page when a configured previous-page button is visible. */
  async goToPreviousPage(signal?: AbortSignal): Promise<boolean> {
    throwIfAborted(signal)
    const clicked = await this.#interaction.click(this.#profile.previousPageButton, {
      waitAfterClickMs: this.#uiUpdateDelayMs,
      signal,
    })
    if (!clicked) {
      return false
    }
    if (this.#driver.waitForLoadState !== undefined) {
      await this.#driver
        .waitForLoadState('domcontentloaded', { timeoutMs: this.#navigationTimeoutMs })
        .catch(() => {})
    }
    return true
  }

  /** Checks whether any anchor on the current SERP matches `targetUrl` on true domain boundaries. */
  async findTargetInResults(targetUrl: string, signal?: AbortSignal): Promise<boolean> {
    throwIfAborted(signal)
    return (await this.#findMatchingResultHref(targetUrl)) !== null
  }

  /** Clicks the matching target link using safely escaped CSS attribute selectors. */
  async clickTargetResult(
    targetUrl: string,
    signal?: AbortSignal,
    preMatched?: { readonly rawHref: string; readonly normalizedUrl: string },
  ): Promise<boolean> {
    throwIfAborted(signal)
    const matched = preMatched ?? (await this.#findMatchingResultHref(targetUrl))
    if (matched === null) {
      return false
    }
    const selectors = [
      `a[href="${escapeCssAttrValue(matched.rawHref)}"]`,
      `a[href*="${escapeCssAttrValue(matched.normalizedUrl)}"]`,
    ]
    const clicked = await this.#interaction.click(selectors, {
      waitAfterClickMs: this.#uiUpdateDelayMs,
      retryCount: 1,
      signal,
    })
    if (clicked && this.#driver.waitForLoadState !== undefined) {
      await this.#driver
        .waitForLoadState('networkidle', { timeoutMs: this.#navigationTimeoutMs })
        .catch(() => {})
    }
    return clicked
  }

  /** Hovers over a matching target link on the current SERP before clicking or navigating. */
  async hoverTargetResult(
    targetUrl: string,
    durationMs: number = 500,
    signal?: AbortSignal,
  ): Promise<boolean> {
    throwIfAborted(signal)
    const matched = await this.#findMatchingResultHref(targetUrl)
    if (matched === null) {
      return false
    }
    const selector = `a[href="${escapeCssAttrValue(matched.rawHref)}"]`
    await this.#interaction.scrollToElement(selector, signal)
    const moved = await this.#interaction.moveToElement(selector, { signal })
    if (!moved) {
      return false
    }
    if (durationMs > 0) {
      await sleepAbortable(durationMs, signal)
    }
    return true
  }

  /** Hovers over a bounded random sample of visible SERP headings to simulate scanning results. */
  async hoverResults(options: HoverResultsOptions): Promise<number> {
    throwIfAborted(options.signal)
    const numResults = Math.max(0, Math.round(options.numResults))
    if (numResults === 0) {
      return 0
    }

    const selector = 'div#search a h3'
    const total = this.#driver.count !== undefined ? await this.#driver.count(selector) : 0
    const cap = Math.min(total, 10)
    let hovered = 0

    for (let i = 0; i < Math.min(numResults, cap); i += 1) {
      throwIfAborted(options.signal)
      const moved = await this.#interaction.moveToElement(`${selector} >> nth=${i}`, {
        signal: options.signal,
      })
      if (!moved) {
        continue
      }
      hovered += 1
      if (options.timePerResult !== undefined) {
        await waitInterval(options.timePerResult, options.signal)
      }
    }
    return hovered
  }

  /** Collects deduplicated SERP results across 1-based pages, failing fast on CAPTCHA gates. */
  async collectResults(options: CollectResultsOptions): Promise<SearchResult[]> {
    throwIfAborted(options.signal)
    const maxPages = options.maxPages ?? 1
    if (!Number.isInteger(maxPages) || maxPages < 1) {
      throw new SerpKitError({
        code: 'INVALID_INPUT',
        message: 'collectResults maxPages must be a positive integer',
      })
    }

    const excludeSponsored = options.excludeSponsored ?? true
    const searchUrl = this.buildSearchUrl({
      keyword: options.keyword,
      gl: options.gl,
      hl: options.hl,
    })

    await this.#emit('collect_results_start', 'collect_results_start')
    await this.#driver.goto(searchUrl, { timeoutMs: this.#navigationTimeoutMs })
    if (this.#uiUpdateDelayMs > 0) {
      await sleepAbortable(this.#uiUpdateDelayMs, options.signal)
    }

    const results: SearchResult[] = []
    const seenLinks = new Set<string>()

    for (let page = 1; page <= maxPages; page += 1) {
      throwIfAborted(options.signal)
      if (await this.isCaptchaDetected(options.signal)) {
        throw new SerpKitError({
          code: 'CAPTCHA_REQUIRED',
          message: 'Search blocked by CAPTCHA or /sorry page',
        })
      }

      if (this.#driver.waitForLoadState !== undefined) {
        await this.#driver
          .waitForLoadState('domcontentloaded', { timeoutMs: this.#navigationTimeoutMs })
          .catch(() => {})
      }

      const containerVisible = await this.#interaction.exists(this.#profile.searchResult, {
        timeoutMs: 3000,
        signal: options.signal,
      })
      if (!containerVisible) {
        await this.#emit('collect_results_no_results', 'collect_results_no_results')
        break
      }

      const rawItems = await this.#driver.evaluate<
        RawExtractedResult[],
        [
          {
            readonly resultSets: SearchProfile['resultSets']
            readonly altSnippets: SearchProfile['snippets']
            readonly sponsoredContainers: SearchProfile['sponsoredContainers']
          },
        ]
      >(EXTRACT_RESULTS_SCRIPT, [
        {
          resultSets: this.#profile.resultSets,
          altSnippets: this.#profile.snippets,
          sponsoredContainers: this.#profile.sponsoredContainers,
        },
      ])
      results.push(
        ...normalizeExtractedResults(
          rawItems,
          this.#profile.baseUrl,
          page,
          excludeSponsored,
          seenLinks,
        ),
      )

      if (page < maxPages) {
        const advanced = await this.goToNextPage(options.signal)
        if (!advanced) {
          break
        }
        if (options.delay !== undefined) {
          await waitInterval(options.delay, options.signal)
        }
      }
    }

    await this.#emit(
      'collect_results_success',
      `collect_results_success|collected=${results.length}`,
      true,
    )
    return results
  }

  /** Searches for `keyword` across `repeat` runs, preserving `maxPages` and failing fast on CAPTCHA. */
  async searchAndVisit(options: SearchAndVisitOptions): Promise<SearchVisitResult> {
    const keyword = options.keyword.trim()
    const targetUrl = options.targetUrl.trim()
    if (keyword.length === 0 || targetUrl.length === 0) {
      throw new SerpKitError({
        code: 'INVALID_INPUT',
        message: 'searchAndVisit requires non-empty keyword and targetUrl',
      })
    }

    const repeat = options.repeat ?? 1
    const maxPages = options.maxPages ?? 1
    if (!Number.isInteger(repeat) || repeat < 1 || !Number.isInteger(maxPages) || maxPages < 1) {
      throw new SerpKitError({
        code: 'INVALID_INPUT',
        message: 'searchAndVisit repeat and maxPages must be positive integers',
      })
    }

    let pagesVisited = 0
    let matchedUrl: string | undefined

    try {
      for (let attempt = 1; attempt <= repeat; attempt += 1) {
        throwIfAborted(options.signal)
        await this.#emit('search_start', `search_start|attempt=${attempt}`)
        await this.gotoGoogle({ gl: options.gl, hl: options.hl, signal: options.signal })

        if (await this.isCaptchaDetected(options.signal)) {
          return this.#captchaVisitResult(pagesVisited, attempt)
        }

        const submitted = await this.#submitSearchKeyword(options)
        if (!submitted) {
          return {
            ok: false,
            status: 'failed',
            pagesVisited,
            attempts: attempt,
            message: 'Unable to focus or submit search input',
          }
        }

        const attemptResult = await this.#scanAttemptPages(options, maxPages, attempt, pagesVisited)
        pagesVisited = attemptResult.pagesVisited
        if (attemptResult.status === 'captcha_required') {
          return attemptResult
        }
        if (attemptResult.ok) {
          matchedUrl = attemptResult.matchedUrl
        }

        if (attempt < repeat && options.delay !== undefined) {
          await waitInterval(options.delay, options.signal)
        }
      }

      if (matchedUrl !== undefined) {
        return {
          ok: true,
          status: 'found',
          matchedUrl,
          pagesVisited,
          attempts: repeat,
          message: 'Target result located and visited',
        }
      }

      return {
        ok: false,
        status: 'not_found',
        pagesVisited,
        attempts: repeat,
        message: 'Target result not found within page budget',
      }
    } catch (error) {
      if (isSerpKitError(error) && error.code === 'ABORTED') {
        return { ok: false, status: 'aborted', pagesVisited, attempts: 0, message: error.message }
      }
      if (isSerpKitError(error) && error.code === 'CAPTCHA_REQUIRED') {
        return this.#captchaVisitResult(pagesVisited, 1)
      }
      return {
        ok: false,
        status: 'failed',
        pagesVisited,
        attempts: 0,
        message: error instanceof Error ? error.message : 'Search failed',
      }
    }
  }

  async #scanAttemptPages(
    options: SearchAndVisitOptions,
    maxPages: number,
    attempt: number,
    initialPagesVisited: number,
  ): Promise<SearchVisitResult> {
    let pagesVisited = initialPagesVisited
    for (let pageNumber = 1; pageNumber <= maxPages; pageNumber += 1) {
      throwIfAborted(options.signal)
      pagesVisited += 1

      if (await this.isCaptchaDetected(options.signal)) {
        return this.#captchaVisitResult(pagesVisited, attempt)
      }

      const matched = await this.#findMatchingResultHref(options.targetUrl)
      if (matched !== null) {
        const clicked = await this.clickTargetResult(options.targetUrl, options.signal, matched)
        if (clicked && (options.scrollAfterVisit ?? true)) {
          await this.#page.scrollPage({
            direction: 'random',
            count: randomInt(2, 4),
            signal: options.signal,
          })
        }
        if (clicked) {
          return {
            ok: true,
            status: 'found',
            matchedUrl: matched.normalizedUrl,
            pagesVisited,
            attempts: attempt,
            message: 'Target result clicked',
          }
        }
      }

      if (pageNumber < maxPages) {
        const advanced = await this.goToNextPage(options.signal)
        if (!advanced) {
          break
        }
      }
    }

    return {
      ok: false,
      status: 'not_found',
      pagesVisited,
      attempts: attempt,
      message: 'Target not found in attempt',
    }
  }

  async #submitSearchKeyword(options: SearchAndVisitOptions): Promise<boolean> {
    const filled = await this.#interaction.fill(this.#profile.searchInput, options.keyword.trim(), {
      delayBeforeTypeMs: 0,
      delayMs: options.typingSpeedMs,
      simulateTypos: options.simulateTypo,
      typoProbability: options.typoPercent !== undefined ? options.typoPercent / 100 : undefined,
      signal: options.signal,
    })
    if (!filled) {
      return false
    }
    if (this.#driver.keyboard !== undefined) {
      await this.#driver.keyboard.press('Enter')
    }
    if (this.#uiUpdateDelayMs > 0) {
      await sleepAbortable(this.#uiUpdateDelayMs, options.signal)
    }
    return true
  }

  async #findMatchingResultHref(
    targetPattern: string,
    excludeSponsored: boolean = true,
  ): Promise<{ readonly rawHref: string; readonly normalizedUrl: string } | null> {
    const links = await this.#driver.evaluate<
      string[],
      [{ readonly sponsoredContainers: SearchProfile['sponsoredContainers']; readonly excludeSponsored: boolean }]
    >(EXTRACT_CANDIDATE_LINKS_SCRIPT, [
      {
        sponsoredContainers: this.#profile.sponsoredContainers,
        excludeSponsored,
      },
    ])
    if (!Array.isArray(links)) {
      return null
    }
    return selectMatchingHref(links, targetPattern, this.#profile.baseUrl)
  }

  #captchaVisitResult(pagesVisited: number, attempts: number): SearchVisitResult {
    return {
      ok: false,
      status: 'captcha_required',
      pagesVisited,
      attempts,
      message: 'CAPTCHA verification required',
    }
  }

  async #emit(key: string, message: string, success?: boolean): Promise<void> {
    this.#logger.info(message, { action: 'search', key })
    await emitProgress(this.#onProgress, {
      action: 'search',
      key,
      message,
      ...(success !== undefined ? { success } : {}),
      ...(this.#getTargetId !== undefined && this.#getTargetId() !== undefined
        ? { targetId: this.#getTargetId() }
        : {}),
    })
  }
}
