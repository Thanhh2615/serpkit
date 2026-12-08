import { afterEach, describe, expect, it, vi } from 'vitest'
import { isSerpKitError } from '../../src/errors.js'
import {
  normalizeInterval,
  randomInterval,
  sleepAbortable,
  waitInterval,
} from '../../src/utils/interval.js'
import {
  buildSearchUrl,
  escapeCssAttrValue,
  isCaptchaUrl,
  isXPathSelector,
  matchesTargetUrl,
  normalizeResultUrl,
  validateHttpUrl,
} from '../../src/utils/url.js'

afterEach(() => {
  vi.useRealTimers()
})

describe('interval coercion, bounds normalization, and AbortSignal cleanup', () => {
  it('coerces numeric strings and normalizes swapped bounds', () => {
    expect(normalizeInterval({ from: ' 25 ', to: '35' })).toEqual({ min: 25, max: 35 })
    expect(normalizeInterval({ from: 10, to: '2' })).toEqual({ min: 2, max: 10 })

    const resolved = randomInterval({ from: '12', to: '4' })
    expect(resolved.number).toBeGreaterThanOrEqual(4)
    expect(resolved.number).toBeLessThanOrEqual(12)
    expect(resolved.millisecond).toBe(Math.round(resolved.number * 1000))
  })

  it('rejects negative, empty, NaN, and Infinity interval bounds', () => {
    for (const bad of [
      { from: -1, to: 5 },
      { from: 1, to: -2 },
      { from: '', to: 5 },
      { from: 'abc', to: 5 },
      { from: Number.NaN, to: 5 },
      { from: 1, to: Number.POSITIVE_INFINITY },
    ]) {
      expect(() => normalizeInterval(bad)).toThrow()
    }
  })

  it('cleans up timeout and AbortSignal listener on completion and on abort', async () => {
    vi.useFakeTimers()
    const controller = new AbortController()
    const addSpy = vi.spyOn(controller.signal, 'addEventListener')
    const removeSpy = vi.spyOn(controller.signal, 'removeEventListener')

    const p1 = sleepAbortable(1000, controller.signal)
    expect(addSpy).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(1000)
    await expect(p1).resolves.toBeUndefined()
    expect(removeSpy).toHaveBeenCalledTimes(1)
    expect(vi.getTimerCount()).toBe(0)

    const controller2 = new AbortController()
    const removeSpy2 = vi.spyOn(controller2.signal, 'removeEventListener')
    const p2 = sleepAbortable(5000, controller2.signal)
    controller2.abort(new Error('cancelled'))
    await expect(p2).rejects.toMatchObject({ code: 'ABORTED' })
    expect(removeSpy2).toHaveBeenCalledTimes(1)
    expect(vi.getTimerCount()).toBe(0)

    const preAborted = new AbortController()
    preAborted.abort()
    let threwSync = false
    let directRejectedPromise: Promise<void> | undefined
    try {
      directRejectedPromise = sleepAbortable(100, preAborted.signal)
    } catch {
      threwSync = true
    }
    expect(threwSync).toBe(false)
    await expect(directRejectedPromise).rejects.toSatisfy(
      (err: unknown) => isSerpKitError(err) && err.code === 'ABORTED',
    )
    await expect(waitInterval({ from: 1, to: 1 }, preAborted.signal)).rejects.toSatisfy(
      (err: unknown) => isSerpKitError(err) && err.code === 'ABORTED',
    )
  })
})

describe('URL validation, search URL building, matching, and escaping', () => {
  it('allows only http/https URLs and rejects javascript:, data:, file:, and invalid strings', () => {
    expect(validateHttpUrl('https://example.com/path?a=1').hostname).toBe('example.com')
    expect(validateHttpUrl(' http://example.org ').protocol).toBe('http:')
    for (const bad of ['', 'javascript:alert(1)', 'data:text/html,hi', 'file:///etc/passwd', 'not a url']) {
      expect(() => validateHttpUrl(bad)).toThrow()
    }
  })

  it('encodes keyword, gl, and hl parameters in buildSearchUrl', () => {
    const url = buildSearchUrl({
      keyword: 'typescript & playwright',
      gl: ' US ',
      hl: 'pt-BR',
    })
    expect(url).toBe(
      'https://www.google.com/search?q=typescript+%26+playwright&gl=us&hl=pt-BR',
    )
    expect(() => buildSearchUrl({ keyword: '   ' })).toThrow()
  })

  it('unwraps Google /url?q= redirects and rejects non-http links in normalizeResultUrl', () => {
    expect(
      normalizeResultUrl(
        'https://www.google.com/url?q=https%3A%2F%2Fdocs.example.com%2Fguide&sa=U',
      ),
    ).toBe('https://docs.example.com/guide')
    expect(normalizeResultUrl('/search?q=nested', 'https://www.google.com')).toBe(
      'https://www.google.com/search?q=nested',
    )
    expect(normalizeResultUrl('javascript:void(0)')).toBeNull()
  })

  it('matches target URLs on domain, path-segment, and query boundaries without false-matching lookalikes', () => {
    expect(matchesTargetUrl('https://docs.example.com/guide', 'example.com')).toBe(true)
    expect(matchesTargetUrl('https://example.com/guide', 'https://example.com/guide')).toBe(true)
    expect(
      matchesTargetUrl(
        'https://www.google.com/url?q=https%3A%2F%2Fexample.com%2Fpost',
        'example.com/post',
      ),
    ).toBe(true)
    expect(matchesTargetUrl('https://evil-example.com/guide', 'example.com')).toBe(false)
    expect(matchesTargetUrl('https://example.com/other', 'example.com/guide')).toBe(false)
    expect(matchesTargetUrl('https://example.com/blog-evil', 'example.com/blog')).toBe(false)
    expect(matchesTargetUrl('https://example.com/blog/entry', 'example.com/blog')).toBe(true)
    expect(matchesTargetUrl('https://example.com/search?id=1&ref=a', 'example.com/search?id=1')).toBe(true)
    expect(matchesTargetUrl('https://example.com/search?id=2', 'example.com/search?id=1')).toBe(false)
    expect(matchesTargetUrl('https://example.com/anything', 'https://example.com/?p=1')).toBe(false)
    expect(matchesTargetUrl('https://example.com/?p=1', 'https://example.com/?p=1')).toBe(true)
  })

  it('detects CAPTCHA /sorry URLs without false-positiving on search queries containing recaptcha', () => {
    expect(isCaptchaUrl('https://www.google.com/sorry/index?continue=https://www.google.com')).toBe(true)
    expect(isCaptchaUrl('https://ipv4.google.com/sorry/')).toBe(true)
    expect(isCaptchaUrl('https://www.google.com/recaptcha/api2/anchor')).toBe(true)
    expect(isCaptchaUrl('https://www.google.com/search?q=recaptcha+tutorial')).toBe(false)
  })

  it('escapes CSS attribute values and classifies CSS vs XPath selectors', () => {
    expect(escapeCssAttrValue('a"b\\c\nd')).toBe('a\\"b\\\\c\\a d')
    expect(isXPathSelector('//button[contains(., "Next")]')).toBe(true)
    expect(isXPathSelector('(//div)[1]')).toBe(true)
    expect(isXPathSelector('xpath=//input')).toBe(true)
    expect(isXPathSelector('input[name="q"]')).toBe(false)
  })
})
