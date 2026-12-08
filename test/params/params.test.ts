import type { AuthProfileOverride, SearchProfileOverride } from '../../src/contracts/types.js'
import { describe, expect, it } from 'vitest'
import { SerpKitError, isSerpKitError } from '../../src/errors.js'
import {
  DEFAULT_AUTH_PROFILE,
  DEFAULT_SEARCH_PROFILE,
  mergeAuthProfile,
  mergeSearchProfile,
} from '../../src/profiles/defaults.js'
import {
  GOOGLE_COUNTRIES,
  GOOGLE_LANGUAGES,
  findCountryByCode,
  findLanguageByCode,
  isValidCountryCode,
  isValidLanguageCode,
} from '../../src/params/index.js'

const LATIN_DIACRITIC_RE = /[\u00C0-\u024F\u1E00-\u1EFF]/

describe('serpkit/params data tables and lookup helpers', () => {
  it('contains exact 243 Google gl countries with zero diacritics', () => {
    expect(GOOGLE_COUNTRIES).toHaveLength(243)
    for (const entry of GOOGLE_COUNTRIES) {
      expect(entry.code.trim().length).toBeGreaterThan(0)
      expect(entry.name.trim().length).toBeGreaterThan(0)
      expect(LATIN_DIACRITIC_RE.test(entry.name)).toBe(false)
    }
    expect(findCountryByCode('us')).toEqual({ code: 'us', name: 'United States' })
    expect(findCountryByCode(' VN ')).toEqual({ code: 'vn', name: 'Viet Nam' })
    expect(findCountryByCode('zz')).toBeUndefined()
    expect(isValidCountryCode('jp')).toBe(true)
    expect(isValidCountryCode('')).toBe(false)
  })

  it('contains exact 154 Google hl languages with normalized ASCII Kurdish (Sorani)', () => {
    expect(GOOGLE_LANGUAGES).toHaveLength(154)
    for (const entry of GOOGLE_LANGUAGES) {
      expect(entry.code.trim().length).toBeGreaterThan(0)
      expect(entry.name.trim().length).toBeGreaterThan(0)
      expect(LATIN_DIACRITIC_RE.test(entry.name)).toBe(false)
    }
    expect(findLanguageByCode('ckb')).toEqual({ code: 'ckb', name: 'Kurdish (Sorani)' })
    expect(findLanguageByCode(' EN ')).toEqual({ code: 'en', name: 'English' })
    expect(findLanguageByCode('unknown')).toBeUndefined()
    expect(isValidLanguageCode('vi')).toBe(true)
    expect(isValidLanguageCode('not-a-lang')).toBe(false)
  })
})

describe('SerpKitError and default profiles', () => {
  it('constructs structured SerpKitError instances and identifies them via isSerpKitError', () => {
    const err = new SerpKitError({
      code: 'CAPTCHA_REQUIRED',
      message: 'Blocked by reCAPTCHA',
      retryable: false,
      details: 'status=sorry',
    })
    const errWithUndefinedDetails = new SerpKitError({
      code: 'TIMEOUT',
      message: 'Timed out',
      details: undefined,
    })
    const typedDetails: string | undefined = errWithUndefinedDetails.details
    expect(typedDetails).toBeUndefined()
    // Explicit `undefined` property assignments must be accepted under exactOptionalPropertyTypes
    const emptySearchOverride: SearchProfileOverride = {
      baseUrl: undefined,
    }
    const emptyAuthOverride: AuthProfileOverride = {
      entryUrl: undefined,
    }
    expect(mergeSearchProfile(emptySearchOverride)).toEqual(DEFAULT_SEARCH_PROFILE)
    expect(mergeAuthProfile(emptyAuthOverride)).toEqual(DEFAULT_AUTH_PROFILE)
    expect(err).toBeInstanceOf(Error)
    expect(err.name).toBe('SerpKitError')
    expect(err.code).toBe('CAPTCHA_REQUIRED')
    expect(err.retryable).toBe(false)
    expect(err.details).toBe('status=sorry')
    expect(isSerpKitError(err)).toBe(true)
    expect(isSerpKitError(new Error('plain'))).toBe(false)
  })

  it('keeps default search and auth profiles clean of YouTube leftovers and diacritics', () => {
    const serializedSearch = JSON.stringify(DEFAULT_SEARCH_PROFILE)
    const serializedAuth = JSON.stringify(DEFAULT_AUTH_PROFILE)
    expect(serializedSearch).not.toMatch(/youtube|tiktok/i)
    expect(serializedAuth).not.toMatch(/youtube|tiktok|#avatar-btn/i)
    expect(LATIN_DIACRITIC_RE.test(serializedSearch)).toBe(false)
    expect(LATIN_DIACRITIC_RE.test(serializedAuth)).toBe(false)
    expect(DEFAULT_SEARCH_PROFILE.sponsoredContainers.length).toBeGreaterThan(0)

    const mergedSearch = mergeSearchProfile({ baseUrl: 'https://www.google.co.uk' })
    expect(mergedSearch.baseUrl).toBe('https://www.google.co.uk')
    expect(mergedSearch.resultSets).toEqual(DEFAULT_SEARCH_PROFILE.resultSets)

    const mergedAuth = mergeAuthProfile({ signInButton: ['a.custom-signin'] })
    expect(mergedAuth.signInButton).toEqual(['a.custom-signin'])
    expect(mergedAuth.emailInput).toEqual(DEFAULT_AUTH_PROFILE.emailInput)
  })
})
