import type { PageDriver } from '../contracts/driver.js'
import { NOOP_LOGGER, emitProgress } from '../contracts/logger.js'
import type { Logger, ProgressCallback } from '../contracts/logger.js'
import type { AuthLoginOptions } from '../contracts/options.js'
import type {
  AuthCredentials,
  AuthProfile,
  AuthProfileOverride,
  LoginResult,
  TotpProvider,
} from '../contracts/types.js'
import { isSerpKitError } from '../errors.js'
import { DEFAULT_TIMINGS, mergeAuthProfile } from '../profiles/defaults.js'
import { sleepAbortable, throwIfAborted } from '../utils/interval.js'
import { resolveTotpCode } from '../utils/totp.js'
import { validateHttpUrl } from '../utils/url.js'
import {
  areCredentialsValid,
  buildLoginResult,
  clickAuthStepAndMark,
  createAuthFlowState,
  detectAuthErrorBanner,
  detectNextAuthStep,
  isKnownAuthOrigin,
  nextClickOrBannerError,
  trackAuthStepRetry,
} from './auth-steps.js'
import type { AuthFlowState, AuthStepKey, StepOutcome } from './auth-steps.js'
import type { InteractionService, ServiceContextHooks } from './interaction.js'

export interface AuthServiceOptions extends ServiceContextHooks {
  readonly profile?: AuthProfileOverride | undefined
  readonly navigationTimeoutMs?: number | undefined
  readonly uiUpdateDelayMs?: number | undefined
  readonly loginTimeoutMs?: number | undefined
  readonly maxAuthRetries?: number | undefined
  readonly totpProvider?: TotpProvider | undefined
}

/** Provides deterministic state-machine authentication for Google accounts with zero CAPTCHA bypass. */
export class AuthService {
  readonly #driver: PageDriver
  readonly #interaction: InteractionService
  readonly #profile: AuthProfile
  readonly #logger: Logger
  readonly #onProgress: ProgressCallback | undefined
  readonly #navigationTimeoutMs: number
  readonly #uiUpdateDelayMs: number
  readonly #loginTimeoutMs: number
  readonly #maxAuthRetries: number
  readonly #totpProvider: TotpProvider | undefined
  readonly #getTargetId: (() => string | undefined) | undefined

  constructor(
    driver: PageDriver,
    interaction: InteractionService,
    options: AuthServiceOptions = {},
  ) {
    this.#driver = driver
    this.#interaction = interaction
    this.#profile = mergeAuthProfile(options.profile)
    this.#logger = options.logger ?? NOOP_LOGGER
    this.#onProgress = options.onProgress
    this.#navigationTimeoutMs =
      options.navigationTimeoutMs ?? DEFAULT_TIMINGS.navigationTimeoutMs
    this.#uiUpdateDelayMs = options.uiUpdateDelayMs ?? DEFAULT_TIMINGS.uiUpdateDelayMs
    this.#loginTimeoutMs = options.loginTimeoutMs ?? DEFAULT_TIMINGS.loginTimeoutMs
    this.#maxAuthRetries = options.maxAuthRetries ?? DEFAULT_TIMINGS.maxAuthRetries
    this.#totpProvider = options.totpProvider
    this.#getTargetId = options.getTargetId
  }

  /** Checks whether an active logged-in indicator is visible on the current page. */
  async isLoggedIn(signal?: AbortSignal): Promise<boolean> {
    throwIfAborted(signal)
    return await this.#interaction.exists(this.#profile.loggedInIndicators, {
      timeoutMs: 0,
      signal,
    })
  }

  /**
   * Executes the Google Account login state machine.
   * Always returns a fresh `LoginResult`, fails fast on `reCAPTCHA` / `/sorry`,
   * and never logs plaintext passwords, TOTP secrets, recovery emails, or OTP codes.
   */
  async login(
    credentials: AuthCredentials,
    options: AuthLoginOptions = {},
  ): Promise<LoginResult> {
    if (!areCredentialsValid(credentials)) {
      return buildLoginResult(false, 'invalid_credentials', 'Valid email and password are required')
    }

    const timeoutMs = options.timeoutMs ?? this.#loginTimeoutMs
    const maxRetries = options.maxRetries ?? this.#maxAuthRetries
    const entryUrl = validateHttpUrl(options.entryUrl ?? this.#profile.entryUrl).toString()
    const startedAt = Date.now()

    try {
      throwIfAborted(options.signal)
      await this.#emit('auth_start', 'auth_start')
      await this.#ensureOnAuthOrigin(entryUrl, options.signal)

      if (await this.isLoggedIn(options.signal)) {
        await this.#emit('already_authenticated', 'already_authenticated', true)
        return buildLoginResult(true, 'already_authenticated', 'Already authenticated')
      }

      if (
        await this.#interaction.exists(this.#profile.signInButton, {
          timeoutMs: 0,
          signal: options.signal,
        })
      ) {
        await this.#interaction.click(this.#profile.signInButton, {
          waitAfterClickMs: this.#uiUpdateDelayMs,
          signal: options.signal,
        })
      }

      return await this.#runLoginLoop(credentials, options, startedAt, timeoutMs, maxRetries)
    } catch (error) {
      if (isSerpKitError(error) && error.code === 'ABORTED') {
        return buildLoginResult(false, 'aborted', error.message)
      }
      const message = error instanceof Error ? error.message : 'Authentication failed'
      await this.#emit('auth_failed', `auth_failed|${message}`, false)
      return buildLoginResult(false, 'failed', message)
    }
  }

  async #ensureOnAuthOrigin(entryUrl: string, signal?: AbortSignal): Promise<void> {
    const currentUrl = await this.#driver.url()
    if (!isKnownAuthOrigin(currentUrl, this.#profile.loggedInHosts)) {
      await this.#driver.goto(entryUrl, { timeoutMs: this.#navigationTimeoutMs })
      if (this.#uiUpdateDelayMs > 0) {
        await sleepAbortable(this.#uiUpdateDelayMs, signal)
      }
    }
  }

  async #runLoginLoop(
    credentials: AuthCredentials,
    options: AuthLoginOptions,
    startedAt: number,
    timeoutMs: number,
    maxRetries: number,
  ): Promise<LoginResult> {
    const state = createAuthFlowState()

    while (Date.now() - startedAt <= timeoutMs) {
      throwIfAborted(options.signal)
      const step = await detectNextAuthStep(
        this.#driver,
        await this.#driver.url(),
        this.#profile,
        this.#interaction,
        state,
        options.signal,
      )
      if (step === null) {
        const missing = await this.#handleNoStepDetected(state, maxRetries, options.signal)
        if (missing !== undefined) {
          return missing
        }
        continue
      }

      state.missingStepRetries = 0
      trackAuthStepRetry(state, step)

      const outcome = await this.#executeStep(step, credentials, state, options)
      if (outcome.terminal !== undefined) {
        return outcome.terminal
      }
      if (!outcome.shouldContinue) {
        return buildLoginResult(false, 'failed', `Login stopped at step ${step}`, step)
      }

      if (outcome.stepSucceeded === false && state.stepRetries >= maxRetries) {
        const banner = await detectAuthErrorBanner(this.#profile, this.#interaction)
        if (banner !== null) {
          return buildLoginResult(false, 'auth_error', banner, step)
        }
        return buildLoginResult(false, 'failed', `Step "${step}" exceeded retry limit`, step)
      }

      if (this.#uiUpdateDelayMs > 0) {
        await sleepAbortable(this.#uiUpdateDelayMs, options.signal)
      }
    }

    return buildLoginResult(false, 'timeout', 'Authentication timed out', state.currentNode ?? undefined)
  }

  async #handleNoStepDetected(
    state: AuthFlowState,
    maxRetries: number,
    signal?: AbortSignal,
  ): Promise<LoginResult | undefined> {
    const banner = await detectAuthErrorBanner(this.#profile, this.#interaction)
    if (banner !== null) {
      await this.#emit('auth_error_banner', 'auth_error_banner', false)
      return buildLoginResult(false, 'auth_error', banner, state.currentNode ?? undefined)
    }

    state.missingStepRetries += 1
    if (state.missingStepRetries > maxRetries) {
      return buildLoginResult(
        false,
        'failed',
        'No recognized authentication step appeared within retry budget',
        state.currentNode ?? undefined,
      )
    }

    if (this.#uiUpdateDelayMs > 0) {
      await sleepAbortable(this.#uiUpdateDelayMs, signal)
    }
    return undefined
  }

  async #executeStep(
    step: AuthStepKey,
    credentials: AuthCredentials,
    state: AuthFlowState,
    options: AuthLoginOptions,
  ): Promise<StepOutcome> {
    switch (step) {
      case 'verificationScreen':
        await this.#emit('captcha_required', 'captcha_required', false)
        return {
          shouldContinue: false,
          terminal: buildLoginResult(false, 'captcha_required', 'CAPTCHA verification required', step),
        }
      case 'loggedInIndicators':
        await this.#emit('authenticated', 'authenticated', true)
        return {
          shouldContinue: false,
          terminal: buildLoginResult(true, 'authenticated', 'Authenticated', step),
        }
      case 'emailInput':
        return await this.#handleEmailStep(credentials.email, state, options.signal)
      case 'passwordInput':
        return await this.#handlePasswordStep(credentials.password, state, options.signal)
      case 'verifyItsYouScreen':
        return await clickAuthStepAndMark(
          step,
          this.#profile.verifyItsYouNextButton,
          this.#interaction,
          state,
          this.#uiUpdateDelayMs,
          options.signal,
        )
      case 'useAnotherAccount':
      case 'understandConfirmButton':
      case 'twoStepDoLaterLink':
        return await clickAuthStepAndMark(
          step,
          this.#profile[step],
          this.#interaction,
          state,
          this.#uiUpdateDelayMs,
          options.signal,
        )
      case 'use2fa':
        return await this.#handleUse2faStep(credentials.totpSecret, state, options)
      case 'twoFactorInput':
        return await this.#handleTwoFactorInputStep(credentials.totpSecret, state, options)
      case 'checkPageRecoveryEmail':
        return await this.#handleCheckRecoveryStep(credentials.recoveryEmail, state, options.signal)
      case 'recoveryEmailInput':
        return await this.#handleRecoveryInputStep(credentials.recoveryEmail, state, options.signal)
      case 'phoneVerification':
        return {
          shouldContinue: false,
          terminal: buildLoginResult(
            false,
            'phone_verification_required',
            'Phone verification challenge encountered',
            step,
          ),
        }
      case 'homeAddressSkipButton':
        return await this.#handleHomeAddressSkip(state, options.signal)
    }
  }

  async #handleEmailStep(
    email: string,
    state: AuthFlowState,
    signal?: AbortSignal,
  ): Promise<StepOutcome> {
    await this.#emit('email_input', 'email_input')
    const filled = await this.#interaction.fill(this.#profile.emailInput, email, {
      delayBeforeTypeMs: 0,
      signal,
    })
    if (!filled) {
      return { shouldContinue: true, stepSucceeded: false }
    }

    const next = await nextClickOrBannerError(
      'emailInput',
      this.#profile.identifierNextButton,
      this.#profile,
      this.#interaction,
      this.#uiUpdateDelayMs,
      signal,
    )
    if (!next.clicked) {
      return next.errorOutcome ?? { shouldContinue: true, stepSucceeded: false }
    }

    state.processedSteps.add('emailInput')
    if (
      await this.#interaction.exists(this.#profile.emailTryAgainButton, { timeoutMs: 0, signal })
    ) {
      if (state.emailTryAgainCount >= 1) {
        return {
          shouldContinue: false,
          terminal: buildLoginResult(false, 'auth_error', 'Email restart loop detected', 'emailInput'),
        }
      }
      state.emailTryAgainCount += 1
      await this.#interaction.click(this.#profile.emailTryAgainButton, {
        waitAfterClickMs: this.#uiUpdateDelayMs,
        signal,
      })
      state.processedSteps.delete('emailInput')
    }
    return { shouldContinue: true, stepSucceeded: true }
  }

  async #handlePasswordStep(
    password: string,
    state: AuthFlowState,
    signal?: AbortSignal,
  ): Promise<StepOutcome> {
    await this.#emit('password_input', 'password_input')
    const filled = await this.#interaction.fill(this.#profile.passwordInput, password, {
      delayBeforeTypeMs: 0,
      secret: true,
      signal,
    })
    if (!filled) {
      return { shouldContinue: true, stepSucceeded: false }
    }

    const next = await nextClickOrBannerError(
      'passwordInput',
      this.#profile.passwordNextButton,
      this.#profile,
      this.#interaction,
      this.#uiUpdateDelayMs,
      signal,
    )
    if (!next.clicked) {
      return next.errorOutcome ?? { shouldContinue: true, stepSucceeded: false }
    }

    state.processedSteps.add('passwordInput')
    if (await this.isLoggedIn(signal)) {
      await this.#emit('authenticated', 'authenticated', true)
      return {
        shouldContinue: false,
        terminal: buildLoginResult(true, 'authenticated', 'Authenticated', 'passwordInput'),
      }
    }
    return { shouldContinue: true, stepSucceeded: true }
  }

  async #handleUse2faStep(
    totpSecret: string | undefined,
    state: AuthFlowState,
    options: AuthLoginOptions,
  ): Promise<StepOutcome> {
    const clicked = await this.#interaction.click(this.#profile.use2fa, {
      waitAfterClickMs: this.#uiUpdateDelayMs,
      signal: options.signal,
    })
    if (!clicked) {
      return { shouldContinue: true, stepSucceeded: false }
    }
    state.processedSteps.add('use2fa')
    return await this.#handleTwoFactorInputStep(totpSecret, state, options)
  }

  async #handleTwoFactorInputStep(
    totpSecret: string | undefined,
    state: AuthFlowState,
    options: AuthLoginOptions,
  ): Promise<StepOutcome> {
    const trimmedSecret = totpSecret?.trim()
    if (trimmedSecret === undefined || trimmedSecret.length === 0) {
      return {
        shouldContinue: false,
        terminal: buildLoginResult(
          false,
          'two_factor_required',
          'Two-factor TOTP secret is required',
          'twoFactorInput',
        ),
      }
    }

    let code: string
    try {
      code = await resolveTotpCode(trimmedSecret, options.totpProvider ?? this.#totpProvider)
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unable to generate TOTP code'
      return {
        shouldContinue: false,
        terminal: buildLoginResult(false, 'auth_error', message, 'twoFactorInput'),
      }
    }

    await this.#emit('two_factor_input', 'two_factor_input')
    const filled = await this.#interaction.fill(this.#profile.twoFactorInput, code, {
      delayBeforeTypeMs: 0,
      secret: true,
      signal: options.signal,
    })
    if (!filled) {
      return { shouldContinue: true, stepSucceeded: false }
    }

    const nextClicked = await this.#interaction.click(this.#profile.next2faButton, {
      waitAfterClickMs: this.#uiUpdateDelayMs,
      signal: options.signal,
    })
    if (!nextClicked) {
      return { shouldContinue: true, stepSucceeded: false }
    }

    state.processedSteps.add('twoFactorInput')
    return { shouldContinue: true, stepSucceeded: true }
  }

  async #handleCheckRecoveryStep(
    recoveryEmail: string | undefined,
    state: AuthFlowState,
    signal?: AbortSignal,
  ): Promise<StepOutcome> {
    const clicked = await this.#interaction.click(this.#profile.checkPageRecoveryEmail, {
      waitAfterClickMs: this.#uiUpdateDelayMs,
      signal,
    })
    if (!clicked) {
      return { shouldContinue: true, stepSucceeded: false }
    }
    state.processedSteps.add('checkPageRecoveryEmail')
    if (
      await this.#interaction.exists(this.#profile.recoveryEmailInput, { timeoutMs: 0, signal })
    ) {
      return await this.#handleRecoveryInputStep(recoveryEmail, state, signal)
    }
    return { shouldContinue: true, stepSucceeded: true }
  }

  async #handleRecoveryInputStep(
    recoveryEmail: string | undefined,
    state: AuthFlowState,
    signal?: AbortSignal,
  ): Promise<StepOutcome> {
    const trimmed = recoveryEmail?.trim()
    if (trimmed === undefined || trimmed.length === 0) {
      return {
        shouldContinue: false,
        terminal: buildLoginResult(
          false,
          'recovery_email_required',
          'Recovery email is required to pass verification',
          'recoveryEmailInput',
        ),
      }
    }

    const filled = await this.#interaction.fill(this.#profile.recoveryEmailInput, trimmed, {
      delayBeforeTypeMs: 0,
      secret: true,
      signal,
    })
    if (!filled) {
      return { shouldContinue: true, stepSucceeded: false }
    }

    const nextClicked = await this.#interaction.click(this.#profile.recoveryEmailNextButton, {
      waitAfterClickMs: this.#uiUpdateDelayMs,
      signal,
    })
    if (!nextClicked) {
      return { shouldContinue: true, stepSucceeded: false }
    }

    state.processedSteps.add('recoveryEmailInput')
    return { shouldContinue: true, stepSucceeded: true }
  }

  async #handleHomeAddressSkip(state: AuthFlowState, signal?: AbortSignal): Promise<StepOutcome> {
    const skipped = await this.#interaction.click(this.#profile.homeAddressSkipButton, {
      waitAfterClickMs: this.#uiUpdateDelayMs,
      retryCount: 0,
      signal,
    })
    if (!skipped) {
      const safeAccountUrl = validateHttpUrl(this.#profile.accountUrl).toString()
      await this.#driver.goto(safeAccountUrl, { timeoutMs: this.#navigationTimeoutMs })
      if (this.#uiUpdateDelayMs > 0) {
        await sleepAbortable(this.#uiUpdateDelayMs, signal)
      }
    }
    state.processedSteps.add('homeAddressSkipButton')
    return { shouldContinue: true, stepSucceeded: true }
  }

  async #emit(key: string, message: string, success?: boolean): Promise<void> {
    this.#logger.info(message, { action: 'auth', key })
    await emitProgress(this.#onProgress, {
      action: 'auth',
      key,
      message,
      ...(success !== undefined ? { success } : {}),
      ...(this.#getTargetId !== undefined && this.#getTargetId() !== undefined
        ? { targetId: this.#getTargetId() }
        : {}),
    })
  }
}
