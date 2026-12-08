import type { PageDriver } from './contracts/driver.js'
import { NOOP_LOGGER } from './contracts/logger.js'
import type { Logger, ProgressCallback } from './contracts/logger.js'
import type { SerpKitOptions } from './contracts/options.js'
import type { AuthProfile, SearchProfile } from './contracts/types.js'
import { mergeAuthProfile, mergeSearchProfile } from './profiles/defaults.js'
import { AuthService } from './services/auth.js'
import { InteractionService } from './services/interaction.js'
import { PageService } from './services/page.js'
import { SearchService } from './services/search.js'

/**
 * Single-layer OOP SDK facade unifying Google Search (`search`), page navigation/scrolling (`page`),
 * Google authentication (`auth`), and low-level DOM/pointer interaction (`interaction`).
 * All internal fields use ES `#private` storage so `JSON.stringify(client)` returns `{}`.
 */
export class SerpKit {
  readonly #driver: PageDriver
  readonly #logger: Logger
  readonly #onProgress: ProgressCallback | undefined
  readonly #options: SerpKitOptions
  readonly #searchProfile: SearchProfile
  readonly #authProfile: AuthProfile
  #targetId: string | undefined
  #interaction: InteractionService | undefined
  #page: PageService | undefined
  #search: SearchService | undefined
  #auth: AuthService | undefined

  constructor(driver: PageDriver, options: SerpKitOptions = {}) {
    this.#driver = driver
    this.#options = options
    this.#logger = options.logger ?? NOOP_LOGGER
    this.#onProgress = options.onProgress
    this.#targetId = options.targetId
    this.#searchProfile = mergeSearchProfile(options.searchProfile)
    this.#authProfile = mergeAuthProfile(options.authProfile)
  }

  /** Returns the current logical target/account identifier attached to progress events. */
  get targetId(): string | undefined {
    return this.#targetId
  }

  /** Updates the logical target identifier without recreating lazy service instances. */
  setTargetId(targetId: string | undefined): this {
    this.#targetId = targetId
    return this
  }

  /** Returns the resolved `SearchProfile` active on this client. */
  get searchProfile(): SearchProfile {
    return this.#searchProfile
  }

  /** Returns the resolved `AuthProfile` active on this client. */
  get authProfile(): AuthProfile {
    return this.#authProfile
  }

  /** Lazily instantiated low-level interaction service. */
  get interaction(): InteractionService {
    if (this.#interaction === undefined) {
      this.#interaction = new InteractionService(this.#driver, this.#options.interaction, {
        logger: this.#logger,
        onProgress: this.#onProgress,
        getTargetId: () => this.#targetId,
      })
    }
    return this.#interaction
  }

  /** Lazily instantiated page navigation and scrolling service. */
  get page(): PageService {
    if (this.#page === undefined) {
      this.#page = new PageService(this.#driver, this.interaction, {
        logger: this.#logger,
        onProgress: this.#onProgress,
        navigationTimeoutMs: this.#options.navigationTimeoutMs,
        getTargetId: () => this.#targetId,
      })
    }
    return this.#page
  }

  /** Lazily instantiated SERP search and extraction service. */
  get search(): SearchService {
    if (this.#search === undefined) {
      this.#search = new SearchService(this.#driver, this.interaction, this.page, {
        profile: this.#searchProfile,
        logger: this.#logger,
        onProgress: this.#onProgress,
        navigationTimeoutMs: this.#options.navigationTimeoutMs,
        uiUpdateDelayMs: this.#options.uiUpdateDelayMs,
        getTargetId: () => this.#targetId,
      })
    }
    return this.#search
  }

  /** Lazily instantiated Google account authentication service. */
  get auth(): AuthService {
    if (this.#auth === undefined) {
      this.#auth = new AuthService(this.#driver, this.interaction, {
        profile: this.#authProfile,
        logger: this.#logger,
        onProgress: this.#onProgress,
        navigationTimeoutMs: this.#options.navigationTimeoutMs,
        uiUpdateDelayMs: this.#options.uiUpdateDelayMs,
        loginTimeoutMs: this.#options.loginTimeoutMs,
        maxAuthRetries: this.#options.maxAuthRetries,
        totpProvider: this.#options.totpProvider,
        getTargetId: () => this.#targetId,
      })
    }
    return this.#auth
  }
}

/** Factory helper returning a new `SerpKit` client instance. */
export function createSerpKit(driver: PageDriver, options?: SerpKitOptions): SerpKit {
  return new SerpKit(driver, options)
}
