import countriesData from './countries.json'
import languagesData from './languages.json'

/** Google search geo-targeting country (`gl`) parameter entry. */
export interface CountryParam {
  readonly code: string
  readonly name: string
}

/** Google search interface language (`hl`) parameter entry. */
export interface LanguageParam {
  readonly code: string
  readonly name: string
}

/** Supported Google `gl` country codes (243 entries). */
export const GOOGLE_COUNTRIES: readonly CountryParam[] = countriesData

/** Supported Google `hl` language codes (154 entries). */
export const GOOGLE_LANGUAGES: readonly LanguageParam[] = languagesData

const COUNTRY_BY_CODE: ReadonlyMap<string, CountryParam> = new Map(
  GOOGLE_COUNTRIES.map((entry) => [entry.code.toLowerCase(), entry] as const),
)

const LANGUAGE_BY_CODE: ReadonlyMap<string, LanguageParam> = new Map(
  GOOGLE_LANGUAGES.map((entry) => [entry.code.toLowerCase(), entry] as const),
)

/** Finds a Google `gl` country entry by its code (case-insensitive, trimmed). */
export function findCountryByCode(code: string): CountryParam | undefined {
  const normalized = code.trim().toLowerCase()
  if (normalized.length === 0) {
    return undefined
  }
  return COUNTRY_BY_CODE.get(normalized)
}

/** Finds a Google `hl` language entry by its code (case-insensitive, trimmed). */
export function findLanguageByCode(code: string): LanguageParam | undefined {
  const normalized = code.trim().toLowerCase()
  if (normalized.length === 0) {
    return undefined
  }
  return LANGUAGE_BY_CODE.get(normalized)
}

/** Returns true when `code` matches a known Google `gl` country entry. */
export function isValidCountryCode(code: string): boolean {
  return findCountryByCode(code) !== undefined
}

/** Returns true when `code` matches a known Google `hl` language entry. */
export function isValidLanguageCode(code: string): boolean {
  return findLanguageByCode(code) !== undefined
}
