import type { BuildSearchUrlOptions } from '../contracts/options.js'
import { SerpKitError } from '../errors.js'

const DEFAULT_BASE_URL = 'https://www.google.com'
const DEFAULT_CAPTCHA_MARKERS = ['/sorry/index', '/sorry/', 'google.com/sorry', 'recaptcha']

/** Validates that `rawUrl` parses cleanly as an `http:` or `https:` URL. */
export function validateHttpUrl(rawUrl: string): URL {
  const trimmed = rawUrl.trim()
  if (trimmed.length === 0) {
    throw new SerpKitError({
      code: 'INVALID_URL',
      message: 'URL must not be empty',
    })
  }

  let parsed: URL
  try {
    parsed = new URL(trimmed)
  } catch (error) {
    throw new SerpKitError({
      code: 'INVALID_URL',
      message: `Invalid URL: ${trimmed}`,
      cause: error,
    })
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new SerpKitError({
      code: 'INVALID_URL',
      message: `Unsupported URL protocol "${parsed.protocol}"; expected http: or https:`,
    })
  }
  return parsed
}

/** Builds a Google search URL with properly percent-encoded `q`, `gl`, and `hl` query parameters. */
export function buildSearchUrl(options: BuildSearchUrlOptions): string {
  const keyword = options.keyword.trim()
  if (keyword.length === 0) {
    throw new SerpKitError({
      code: 'INVALID_INPUT',
      message: 'Search keyword must not be empty',
    })
  }

  const base = validateHttpUrl(options.baseUrl ?? DEFAULT_BASE_URL)
  const searchUrl = new URL('/search', base.origin)
  searchUrl.searchParams.set('q', keyword)

  const gl = options.gl?.trim().toLowerCase()
  if (gl !== undefined && gl.length > 0) {
    searchUrl.searchParams.set('gl', gl)
  }

  const hl = options.hl?.trim()
  if (hl !== undefined && hl.length > 0) {
    searchUrl.searchParams.set('hl', hl)
  }

  return searchUrl.toString()
}

function tryParseHttpUrl(rawUrl: string, baseUrl?: string): URL | null {
  try {
    const parsed = baseUrl !== undefined ? new URL(rawUrl.trim(), baseUrl) : new URL(rawUrl.trim())
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null
    }
    return parsed
  } catch {
    return null
  }
}

/** Normalizes a SERP result link and unwraps Google `/url?q=` redirect wrappers when present. */
export function normalizeResultUrl(rawUrl: string, baseUrl?: string): string | null {
  const parsed = tryParseHttpUrl(rawUrl, baseUrl)
  if (parsed === null) {
    return null
  }

  const host = parsed.hostname.toLowerCase()
  const isGoogleRedirect =
    (host === 'google.com' || host.endsWith('.google.com')) && parsed.pathname === '/url'
  if (isGoogleRedirect) {
    const nested = parsed.searchParams.get('q') ?? parsed.searchParams.get('url')
    if (nested !== null) {
      const unwrapped = tryParseHttpUrl(nested)
      if (unwrapped !== null) {
        return unwrapped.toString()
      }
    }
  }

  return parsed.toString()
}

function stripLeadingWww(hostname: string): string {
  const lower = hostname.toLowerCase()
  return lower.startsWith('www.') ? lower.slice(4) : lower
}

function parseTargetPattern(targetPattern: string): {
  readonly host: string
  readonly pathPrefix: string
  readonly searchParams: URLSearchParams
  readonly hasQuery: boolean
} | null {
  const trimmed = targetPattern.trim()
  if (trimmed.length === 0) {
    return null
  }

  const normalizedInput = /^[a-zA-Z][a-zA-Z\d+.-]*:\/\//.test(trimmed)
    ? trimmed
    : `https://${trimmed}`
  const parsed = tryParseHttpUrl(normalizedInput)
  if (parsed === null) {
    return null
  }

  return {
    host: stripLeadingWww(parsed.hostname),
    pathPrefix: parsed.pathname === '/' ? '' : parsed.pathname,
    searchParams: parsed.searchParams,
    hasQuery: parsed.search.length > 0,
  }
}

function matchesPathPrefix(candidatePath: string, pathPrefix: string): boolean {
  if (pathPrefix.length === 0) {
    return true
  }
  const normalizedPrefix = pathPrefix.endsWith('/') ? pathPrefix.slice(0, -1) : pathPrefix
  return (
    candidatePath === pathPrefix ||
    candidatePath === normalizedPrefix ||
    candidatePath.startsWith(`${normalizedPrefix}/`)
  )
}

function matchesQueryParams(candidateParams: URLSearchParams, targetParams: URLSearchParams): boolean {
  for (const [key, value] of targetParams.entries()) {
    if (!candidateParams.getAll(key).includes(value)) {
      return false
    }
  }
  return true
}

/**
 * Checks whether `candidateUrl` matches `targetPattern` on true domain, path-segment,
 * and query-parameter boundaries (preventing lookalike host or partial-slug matches).
 */
export function matchesTargetUrl(candidateUrl: string, targetPattern: string): boolean {
  const target = parseTargetPattern(targetPattern)
  if (target === null) {
    return false
  }

  const normalizedCandidate = normalizeResultUrl(candidateUrl)
  if (normalizedCandidate === null) {
    return false
  }

  const candidate = tryParseHttpUrl(normalizedCandidate)
  if (candidate === null) {
    return false
  }

  const candidateHost = stripLeadingWww(candidate.hostname)
  const hostMatches =
    candidateHost === target.host || candidateHost.endsWith(`.${target.host}`)
  if (!hostMatches) {
    return false
  }

  if (!matchesPathPrefix(candidate.pathname, target.pathPrefix)) {
    return false
  }

  if (target.hasQuery && !matchesQueryParams(candidate.searchParams, target.searchParams)) {
    return false
  }

  return true
}

/** Detects `/sorry` or CAPTCHA verification URLs without matching search query `q` terms. */
export function isCaptchaUrl(
  rawUrl: string,
  markers: readonly string[] = DEFAULT_CAPTCHA_MARKERS,
): boolean {
  const trimmed = rawUrl.trim()
  if (trimmed.length === 0) {
    return false
  }

  const parsed = tryParseHttpUrl(trimmed)
  if (parsed !== null) {
    const surface = `${parsed.hostname}${parsed.pathname}`.toLowerCase()
    for (const marker of markers) {
      const normalized = marker.trim().toLowerCase()
      if (normalized.length > 0 && surface.includes(normalized)) {
        return true
      }
    }
    return false
  }

  const lower = trimmed.toLowerCase()
  return markers.some((marker) => {
    const normalized = marker.trim().toLowerCase()
    return normalized.length > 0 && lower.includes(normalized)
  })
}

/** Escapes special characters for safe interpolation inside CSS double-quoted attribute selectors. */
export function escapeCssAttrValue(value: string): string {
  let out = ''
  for (const ch of value) {
    if (ch === '\\' || ch === '"') {
      out += `\\${ch}`
    } else if (ch === '\n') {
      out += '\\a '
    } else if (ch === '\r') {
      out += '\\d '
    } else if (ch === '\0') {
      out += '\\fffd '
    } else {
      out += ch
    }
  }
  return out
}

/** Returns true when a selector string uses XPath syntax (`//`, `(//`, or `xpath=`). */
export function isXPathSelector(selector: string): boolean {
  const trimmed = selector.trim()
  return (
    trimmed.startsWith('//') ||
    trimmed.startsWith('(//') ||
    trimmed.startsWith('xpath=')
  )
}
