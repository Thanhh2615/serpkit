export { SerpKit, createSerpKit } from './client.js'
export { SerpKitError, isSerpKitError } from './errors.js'
export type { SerpKitErrorCode, SerpKitErrorOptions } from './errors.js'
export { NOOP_LOGGER, emitProgress } from './contracts/logger.js'
export type {
  AuthCredentials,
  AuthLoginOptions,
  AuthProfile,
  AuthProfileOverride,
  BoundingBox,
  BuildSearchUrlOptions,
  ClickOptions,
  CollectResultsOptions,
  FillOptions,
  GotoOptions,
  HoverResultsOptions,
  InteractionConfig,
  IntervalRange,
  KeyboardDriver,
  LoadState,
  Logger,
  LoginResult,
  LoginStatus,
  MouseDriver,
  MouseMoveOptions,
  PageDriver,
  ProgressCallback,
  ProgressEvent,
  ResolvedInterval,
  ResultSelectorSet,
  ScrollDirection,
  ScrollOptions,
  ScrollSpeed,
  ScrollType,
  ScrollWithTypeOptions,
  SearchAndVisitOptions,
  SearchProfile,
  SearchProfileOverride,
  SearchResult,
  SearchVisitResult,
  SearchVisitStatus,
  SerpKitOptions,
  TotpAlgorithm,
  TotpOptions,
  TotpProvider,
  TypingOptions,
  ViewportSize,
  VisitUrlOptions,
} from './contracts/index.js'
export {
  DEFAULT_AUTH_PROFILE,
  DEFAULT_REFERRERS,
  DEFAULT_SEARCH_PROFILE,
  DEFAULT_TIMINGS,
  mergeAuthProfile,
  mergeSearchProfile,
} from './profiles/defaults.js'
export type { DefaultReferrerKey } from './profiles/defaults.js'
export { AuthService } from './services/auth.js'
export type { AuthServiceOptions } from './services/auth.js'
export { InteractionService } from './services/interaction.js'
export type { ServiceContextHooks } from './services/interaction.js'
export { PageService } from './services/page.js'
export type { PageServiceOptions } from './services/page.js'
export { SearchService } from './services/search.js'
export type { SearchServiceOptions } from './services/search.js'
export {
  buildSearchUrl,
  decodeBase32,
  escapeCssAttrValue,
  generateTotp,
  isCaptchaUrl,
  isXPathSelector,
  matchesTargetUrl,
  normalizeInterval,
  normalizeResultUrl,
  randomFloat,
  randomInt,
  randomInterval,
  resolveTotpCode,
  sleepAbortable,
  throwIfAborted,
  validateHttpUrl,
  waitInterval,
} from './utils/index.js'
