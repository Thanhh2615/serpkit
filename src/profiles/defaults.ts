import type {
  AuthProfile,
  AuthProfileOverride,
  SearchProfile,
  SearchProfileOverride,
} from '../contracts/types.js'

/** Neutral preset referrer origins for `PageService.visitUrl`. */
export const DEFAULT_REFERRERS = {
  google: 'https://www.google.com/',
  bing: 'https://www.bing.com/',
  duckduckgo: 'https://duckduckgo.com/',
} as const

/** Key union of `DEFAULT_REFERRERS`. */
export type DefaultReferrerKey = keyof typeof DEFAULT_REFERRERS

/** Default operational timeouts shared across SerpKit services. */
export const DEFAULT_TIMINGS = {
  navigationTimeoutMs: 10000,
  uiUpdateDelayMs: 500,
  loginTimeoutMs: 120000,
  maxAuthRetries: 5,
} as const

/** Default Google Search DOM selectors, sponsored containers, and CAPTCHA markers. */
export const DEFAULT_SEARCH_PROFILE: SearchProfile = {
  baseUrl: 'https://www.google.com',
  searchInput: ['textarea[name="q"]', 'input[name="q"]', 'textarea', '#mib'],
  searchResult: ['#rso', '#search'],
  snippets: ['.VwiC3b', '[data-sncf="1"]', 'div[style*="webkit-line-clamp"]', 'div[role="text"]'],
  sponsoredContainers: [
    '#tads',
    '#tadsb',
    '#bottomads',
    '[data-text-ad]',
    '[data-ad-slot]',
    '.uEierd',
    'div[aria-label="Ads"]',
  ],
  sorryMarkers: ['/sorry/index', '/sorry/', 'google.com/sorry', 'unusual traffic'],
  captchaSelectors: [
    'iframe[title="reCAPTCHA"]',
    'iframe[src*="recaptcha"]',
    '#captcha-form',
    '#recaptcha',
  ],
  nextPageButton: ['a#pnnext', '#pnnext', 'a[aria-label="Next"]'],
  previousPageButton: ['a#pnprev', '#pnprev', 'a[aria-label="Previous"]'],
  autocompleteItem: ['li[data-attrid="AutocompletePrediction"]'],
  resultSets: [
    { container: '#search div[data-hveid]', title: 'h3', snippet: '.VwiC3b' },
    { container: '#rso div[data-hveid]', title: 'h3', snippet: '[data-sncf="1"]' },
    { container: '.g', title: 'h3', snippet: 'div[style*="webkit-line-clamp"]' },
    { container: 'div[jscontroller][data-hveid]', title: 'h3', snippet: 'div[role="text"]' },
  ],
}

/** Default Google Account authentication selectors (ASCII/English defaults, overrideable per locale). */
export const DEFAULT_AUTH_PROFILE: AuthProfile = {
  entryUrl: 'https://www.google.com',
  accountUrl: 'https://myaccount.google.com',
  loggedInHosts: ['google.com', 'myaccount.google.com', 'accounts.google.com'],
  signInButton: ['a[href*="accounts.google.com/ServiceLogin"]'],
  loggedInIndicators: ['a[href*="SignOutOptions"]', 'a[aria-label*="Google Account"]'],
  emailInput: ['#identifierId', 'input[name="identifier"]'],
  emailTryAgainButton: ['a[href^="/restart?"]'],
  identifierNextButton: ['#identifierNext', '#identifierNext button'],
  passwordInput: ['input[type="password"]', '#password input[type="password"]'],
  passwordNextButton: ['#passwordNext', '#passwordNext button'],
  useAnotherAccount: ['li:nth-last-child(2) div[role="link"]', 'div[role="link"][jsname="rwl3qc"]'],
  emailError: ['form #i8', 'form #c25'],
  passwordError: ['form #c0', 'form #c17'],
  passkeyEnrollment: ['img[src*="passkey_enrollment.svg"]'],
  use2fa: ['li > div[data-challengetype="6"]', '//li[.//div[contains(., "Google Authenticator")]]'],
  twoFactorInput: ['#totpPin', '[name="totpPin"]'],
  next2faButton: ['#totpNext button', '#totpNext'],
  phoneVerification: ['#countryList', 'input[type="tel"]'],
  checkPageRecoveryEmail: [
    'div[data-challengetype="12"]',
    'input[type="email"][name="knowledgePreregisteredEmailResponse"]',
  ],
  recoveryEmailInput: [
    'label[for="c11"] > input[type="email"]',
    'input[type="email"][name="knowledgePreregisteredEmailResponse"]',
    'input#c11[type="email"]',
  ],
  recoveryEmailNextButton: ['button[aria-label="Save"]', 'div[jsname="k77Iif"] button'],
  homeAddressSkipButton: ['div[data-existing-home] button[jsname="ZUkOIc"]', 'button[aria-label="Skip"]'],
  verificationScreen: ['iframe[title="reCAPTCHA"]', 'iframe[src*="recaptcha"]', '#captcha-form'],
  verifyItsYouScreen: ['input[type="hidden"][id="identifierId"][name="identifier"]'],
  verifyItsYouNextButton: [
    '[data-is-consent="false"] #identifierNext button[jsname="LgbsSe"]',
    'div[jsname="DH6Rkf"] div[jsname="Njthtb"][id="identifierNext"] button[type="button"]',
    'div[jsname="DhK0U"] div[jsname="k77Iif"] div[jsname="Njthtb"] button[jsname="LgbsSe"][type="button"]',
  ],
  understandConfirmButton: ['#confirm', 'input[name="confirm"]'],
  twoStepDoLaterLink: ['c-wiz a[href*="ServiceLogin"]:not([target="_blank"])'],
}

/** Merges caller overrides onto `DEFAULT_SEARCH_PROFILE` without mutating defaults. */
export function mergeSearchProfile(override?: SearchProfileOverride): SearchProfile {
  if (override === undefined) {
    return { ...DEFAULT_SEARCH_PROFILE }
  }
  return {
    baseUrl: override.baseUrl ?? DEFAULT_SEARCH_PROFILE.baseUrl,
    searchInput: override.searchInput ?? DEFAULT_SEARCH_PROFILE.searchInput,
    searchResult: override.searchResult ?? DEFAULT_SEARCH_PROFILE.searchResult,
    snippets: override.snippets ?? DEFAULT_SEARCH_PROFILE.snippets,
    sponsoredContainers: override.sponsoredContainers ?? DEFAULT_SEARCH_PROFILE.sponsoredContainers,
    sorryMarkers: override.sorryMarkers ?? DEFAULT_SEARCH_PROFILE.sorryMarkers,
    captchaSelectors: override.captchaSelectors ?? DEFAULT_SEARCH_PROFILE.captchaSelectors,
    nextPageButton: override.nextPageButton ?? DEFAULT_SEARCH_PROFILE.nextPageButton,
    previousPageButton: override.previousPageButton ?? DEFAULT_SEARCH_PROFILE.previousPageButton,
    autocompleteItem: override.autocompleteItem ?? DEFAULT_SEARCH_PROFILE.autocompleteItem,
    resultSets: override.resultSets ?? DEFAULT_SEARCH_PROFILE.resultSets,
  }
}

/** Merges caller overrides onto `DEFAULT_AUTH_PROFILE` without mutating defaults. */
export function mergeAuthProfile(override?: AuthProfileOverride): AuthProfile {
  if (override === undefined) {
    return { ...DEFAULT_AUTH_PROFILE }
  }
  return {
    entryUrl: override.entryUrl ?? DEFAULT_AUTH_PROFILE.entryUrl,
    accountUrl: override.accountUrl ?? DEFAULT_AUTH_PROFILE.accountUrl,
    loggedInHosts: override.loggedInHosts ?? DEFAULT_AUTH_PROFILE.loggedInHosts,
    signInButton: override.signInButton ?? DEFAULT_AUTH_PROFILE.signInButton,
    loggedInIndicators: override.loggedInIndicators ?? DEFAULT_AUTH_PROFILE.loggedInIndicators,
    emailInput: override.emailInput ?? DEFAULT_AUTH_PROFILE.emailInput,
    emailTryAgainButton: override.emailTryAgainButton ?? DEFAULT_AUTH_PROFILE.emailTryAgainButton,
    identifierNextButton: override.identifierNextButton ?? DEFAULT_AUTH_PROFILE.identifierNextButton,
    passwordInput: override.passwordInput ?? DEFAULT_AUTH_PROFILE.passwordInput,
    passwordNextButton: override.passwordNextButton ?? DEFAULT_AUTH_PROFILE.passwordNextButton,
    useAnotherAccount: override.useAnotherAccount ?? DEFAULT_AUTH_PROFILE.useAnotherAccount,
    emailError: override.emailError ?? DEFAULT_AUTH_PROFILE.emailError,
    passwordError: override.passwordError ?? DEFAULT_AUTH_PROFILE.passwordError,
    passkeyEnrollment: override.passkeyEnrollment ?? DEFAULT_AUTH_PROFILE.passkeyEnrollment,
    use2fa: override.use2fa ?? DEFAULT_AUTH_PROFILE.use2fa,
    twoFactorInput: override.twoFactorInput ?? DEFAULT_AUTH_PROFILE.twoFactorInput,
    next2faButton: override.next2faButton ?? DEFAULT_AUTH_PROFILE.next2faButton,
    phoneVerification: override.phoneVerification ?? DEFAULT_AUTH_PROFILE.phoneVerification,
    checkPageRecoveryEmail: override.checkPageRecoveryEmail ?? DEFAULT_AUTH_PROFILE.checkPageRecoveryEmail,
    recoveryEmailInput: override.recoveryEmailInput ?? DEFAULT_AUTH_PROFILE.recoveryEmailInput,
    recoveryEmailNextButton: override.recoveryEmailNextButton ?? DEFAULT_AUTH_PROFILE.recoveryEmailNextButton,
    homeAddressSkipButton: override.homeAddressSkipButton ?? DEFAULT_AUTH_PROFILE.homeAddressSkipButton,
    verificationScreen: override.verificationScreen ?? DEFAULT_AUTH_PROFILE.verificationScreen,
    verifyItsYouScreen: override.verifyItsYouScreen ?? DEFAULT_AUTH_PROFILE.verifyItsYouScreen,
    verifyItsYouNextButton: override.verifyItsYouNextButton ?? DEFAULT_AUTH_PROFILE.verifyItsYouNextButton,
    understandConfirmButton: override.understandConfirmButton ?? DEFAULT_AUTH_PROFILE.understandConfirmButton,
    twoStepDoLaterLink: override.twoStepDoLaterLink ?? DEFAULT_AUTH_PROFILE.twoStepDoLaterLink,
  }
}
