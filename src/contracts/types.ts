/** Range bounds in seconds (or counts) accepted from code or serialized UI forms. */
export interface IntervalRange {
  readonly from: number | string
  readonly to: number | string
}

/** Resolved random interval output in epoch ms, duration ms, and raw numeric value. */
export interface ResolvedInterval {
  readonly time: number
  readonly millisecond: number
  readonly number: number
}

/** Relative scroll pacing presets. */
export type ScrollSpeed = 'slow' | 'medium' | 'fast'

/** Scroll direction mode. */
export type ScrollDirection = 'up' | 'down' | 'random'

/** High-level scroll pattern used by `PageService.scrollWithType`. */
export type ScrollType = 'random' | 'smooth' | 'reading' | 'up_down'

/** Extracted organic search result item. */
export interface SearchResult {
  readonly title: string
  readonly link: string
  readonly snippet: string
  readonly rankInPage: number
  readonly page: number
}

/** Terminal outcome statuses for `SearchService.searchAndVisit`. */
export type SearchVisitStatus =
  | 'found'
  | 'not_found'
  | 'captcha_required'
  | 'aborted'
  | 'failed'

/** Outcome payload returned by `SearchService.searchAndVisit`. */
export interface SearchVisitResult {
  readonly ok: boolean
  readonly status: SearchVisitStatus
  readonly matchedUrl?: string | undefined
  readonly pagesVisited: number
  readonly attempts: number
  readonly message: string
}

/** Terminal outcome statuses for `AuthService.login`. */
export type LoginStatus =
  | 'authenticated'
  | 'already_authenticated'
  | 'captcha_required'
  | 'invalid_credentials'
  | 'auth_error'
  | 'two_factor_required'
  | 'recovery_email_required'
  | 'phone_verification_required'
  | 'timeout'
  | 'aborted'
  | 'failed'

/** Outcome payload returned by `AuthService.login`. */
export interface LoginResult {
  readonly ok: boolean
  readonly status: LoginStatus
  readonly message: string
  readonly step?: string | undefined
}

/** Credentials consumed by `AuthService.login`. */
export interface AuthCredentials {
  readonly email: string
  readonly password: string
  readonly totpSecret?: string | undefined
  readonly recoveryEmail?: string | undefined
}

/** Supported HMAC algorithms for RFC 6238 TOTP generation. */
export type TotpAlgorithm = 'sha1' | 'sha256' | 'sha512'

/** Options controlling RFC 6238 TOTP code generation. */
export interface TotpOptions {
  readonly timestampMs?: number | undefined
  readonly periodSeconds?: number | undefined
  readonly digits?: number | undefined
  readonly algorithm?: TotpAlgorithm | undefined
}

/** Optional external TOTP provider hook overriding built-in RFC 6238 generation. */
export type TotpProvider = (secret: string) => string | Promise<string>

/** Selector tuple for extracting SERP container, title, and snippet text. */
export interface ResultSelectorSet {
  readonly container: string
  readonly title: string
  readonly snippet: string
}

/** Configurable Google Search selector and marker profile. */
export interface SearchProfile {
  readonly baseUrl: string
  readonly searchInput: readonly string[]
  readonly searchResult: readonly string[]
  readonly snippets: readonly string[]
  readonly sponsoredContainers: readonly string[]
  readonly sorryMarkers: readonly string[]
  readonly captchaSelectors: readonly string[]
  readonly nextPageButton: readonly string[]
  readonly previousPageButton: readonly string[]
  readonly autocompleteItem: readonly string[]
  readonly resultSets: readonly ResultSelectorSet[]
}

/** Partial override object for `SearchProfile`. */
export type SearchProfileOverride = {
  readonly [K in keyof SearchProfile]?: SearchProfile[K] | undefined
}

/** Configurable Google authentication selector and endpoint profile. */
export interface AuthProfile {
  readonly entryUrl: string
  readonly accountUrl: string
  readonly loggedInHosts: readonly string[]
  readonly signInButton: readonly string[]
  readonly loggedInIndicators: readonly string[]
  readonly emailInput: readonly string[]
  readonly emailTryAgainButton: readonly string[]
  readonly identifierNextButton: readonly string[]
  readonly passwordInput: readonly string[]
  readonly passwordNextButton: readonly string[]
  readonly useAnotherAccount: readonly string[]
  readonly emailError: readonly string[]
  readonly passwordError: readonly string[]
  readonly passkeyEnrollment: readonly string[]
  readonly use2fa: readonly string[]
  readonly twoFactorInput: readonly string[]
  readonly next2faButton: readonly string[]
  readonly phoneVerification: readonly string[]
  readonly checkPageRecoveryEmail: readonly string[]
  readonly recoveryEmailInput: readonly string[]
  readonly recoveryEmailNextButton: readonly string[]
  readonly homeAddressSkipButton: readonly string[]
  readonly verificationScreen: readonly string[]
  readonly verifyItsYouScreen: readonly string[]
  readonly verifyItsYouNextButton: readonly string[]
  readonly understandConfirmButton: readonly string[]
  readonly twoStepDoLaterLink: readonly string[]
}

/** Partial override object for `AuthProfile`. */
export type AuthProfileOverride = {
  readonly [K in keyof AuthProfile]?: AuthProfile[K] | undefined
}
