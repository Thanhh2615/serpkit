import type { PageDriver } from '../contracts/driver.js'
import type {
  AuthCredentials,
  AuthProfile,
  LoginResult,
  LoginStatus,
} from '../contracts/types.js'
import { throwIfAborted } from '../utils/interval.js'
import { isCaptchaUrl } from '../utils/url.js'
import type { InteractionService } from './interaction.js'

export type AuthStepKey =
  | 'verificationScreen'
  | 'loggedInIndicators'
  | 'verifyItsYouScreen'
  | 'emailInput'
  | 'passwordInput'
  | 'twoFactorInput'
  | 'use2fa'
  | 'useAnotherAccount'
  | 'recoveryEmailInput'
  | 'checkPageRecoveryEmail'
  | 'phoneVerification'
  | 'homeAddressSkipButton'
  | 'understandConfirmButton'
  | 'twoStepDoLaterLink'

export interface AuthFlowState {
  currentNode: AuthStepKey | null
  stepRetries: number
  missingStepRetries: number
  accountChooserChecks: number
  accountChooserDone: boolean
  emailTryAgainCount: number
  readonly processedSteps: Set<AuthStepKey>
}

export interface StepOutcome {
  readonly shouldContinue: boolean
  readonly terminal?: LoginResult | undefined
  readonly stepSucceeded?: boolean | undefined
}

export const AUTH_STEP_PRIORITY: readonly AuthStepKey[] = [
  'verificationScreen',
  'loggedInIndicators',
  'verifyItsYouScreen',
  'emailInput',
  'passwordInput',
  'twoFactorInput',
  'use2fa',
  'useAnotherAccount',
  'recoveryEmailInput',
  'checkPageRecoveryEmail',
  'phoneVerification',
  'homeAddressSkipButton',
  'understandConfirmButton',
  'twoStepDoLaterLink',
]

export function buildLoginResult(
  ok: boolean,
  status: LoginStatus,
  message: string,
  step?: string,
): LoginResult {
  return {
    ok,
    status,
    message,
    ...(step !== undefined ? { step } : {}),
  }
}

export function areCredentialsValid(credentials: AuthCredentials): boolean {
  const email = credentials.email.trim()
  return email.length > 0 && email.includes('@') && credentials.password.length > 0
}

export function createAuthFlowState(): AuthFlowState {
  return {
    currentNode: null,
    stepRetries: 0,
    missingStepRetries: 0,
    accountChooserChecks: 0,
    accountChooserDone: false,
    emailTryAgainCount: 0,
    processedSteps: new Set(),
  }
}

export function trackAuthStepRetry(state: AuthFlowState, step: AuthStepKey): void {
  if (state.currentNode === step) {
    state.stepRetries += 1
  } else {
    state.currentNode = step
    state.stepRetries = 0
  }
}

export function isKnownAuthOrigin(rawUrl: string, allowedHosts: readonly string[]): boolean {
  try {
    const parsed = new URL(rawUrl)
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return false
    }
    const hostname = parsed.hostname.toLowerCase()
    return allowedHosts.some((host) => {
      const normalized = host.trim().toLowerCase()
      return normalized.length > 0 && (hostname === normalized || hostname.endsWith(`.${normalized}`))
    })
  } catch {
    return false
  }
}

async function hasDomElement(
  driver: PageDriver,
  interaction: InteractionService,
  selectors: readonly string[],
  signal?: AbortSignal,
): Promise<boolean> {
  if (driver.count !== undefined) {
    for (const selector of selectors) {
      throwIfAborted(signal)
      try {
        if ((await driver.count(selector)) > 0) {
          return true
        }
      } catch {
        continue
      }
    }
  }
  return await interaction.exists(selectors, { timeoutMs: 0, signal })
}

export async function detectNextAuthStep(
  driver: PageDriver,
  currentUrl: string,
  profile: AuthProfile,
  interaction: InteractionService,
  state: AuthFlowState,
  signal?: AbortSignal,
): Promise<AuthStepKey | null> {
  if (isCaptchaUrl(currentUrl)) {
    return 'verificationScreen'
  }

  for (const step of AUTH_STEP_PRIORITY) {
    throwIfAborted(signal)
    if (step === 'useAnotherAccount' && state.accountChooserDone) {
      continue
    }
    if (
      state.processedSteps.has(step) &&
      step !== 'verificationScreen' &&
      step !== 'loggedInIndicators'
    ) {
      continue
    }

    if (step === 'verifyItsYouScreen') {
      const hasHiddenMarker = await hasDomElement(driver, interaction, profile.verifyItsYouScreen, signal)
      const hasNextButton = hasHiddenMarker
        ? await interaction.exists(profile.verifyItsYouNextButton, { timeoutMs: 0, signal })
        : false
      if (!hasNextButton) {
        continue
      }
      return step
    }

    const found = await interaction.exists(profile[step], { timeoutMs: 0, signal })
    if (!found) {
      continue
    }

    if (step === 'useAnotherAccount') {
      state.accountChooserChecks += 1
      if (state.accountChooserChecks >= 2) {
        state.accountChooserDone = true
      }
    }
    return step
  }

  return null
}

export async function detectAuthErrorBanner(
  profile: AuthProfile,
  interaction: InteractionService,
): Promise<string | null> {
  const emailErr = await interaction.getText(profile.emailError)
  if (emailErr !== null && emailErr.length > 2) {
    return emailErr
  }
  const passwordErr = await interaction.getText(profile.passwordError)
  if (passwordErr !== null && passwordErr.length > 2) {
    return passwordErr
  }
  return null
}

export async function clickAuthStepAndMark(
  step: AuthStepKey,
  selectors: readonly string[],
  interaction: InteractionService,
  state: AuthFlowState,
  waitAfterClickMs: number,
  signal?: AbortSignal,
): Promise<StepOutcome> {
  const clicked = await interaction.click(selectors, {
    waitAfterClickMs,
    signal,
  })
  if (!clicked) {
    return { shouldContinue: true, stepSucceeded: false }
  }
  state.processedSteps.add(step)
  return { shouldContinue: true, stepSucceeded: true }
}

export async function nextClickOrBannerError(
  step: AuthStepKey,
  selectors: readonly string[],
  profile: AuthProfile,
  interaction: InteractionService,
  waitAfterClickMs: number,
  signal?: AbortSignal,
): Promise<{ readonly clicked: boolean; readonly errorOutcome?: StepOutcome | undefined }> {
  const clicked = await interaction.click(selectors, { waitAfterClickMs, signal })
  if (clicked) {
    return { clicked: true }
  }
  const banner = await detectAuthErrorBanner(profile, interaction)
  if (banner !== null) {
    return {
      clicked: false,
      errorOutcome: {
        shouldContinue: false,
        terminal: buildLoginResult(false, 'auth_error', banner, step),
      },
    }
  }
  return { clicked: false }
}
