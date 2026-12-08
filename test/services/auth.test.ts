import { describe, expect, it, vi } from 'vitest'
import type { ProgressEvent } from '../../src/contracts/logger.js'
import { AuthService } from '../../src/services/auth.js'
import { InteractionService } from '../../src/services/interaction.js'
import { MockPageDriver } from '../helpers/mock-page.js'

describe('AuthService', () => {
  it('stores all state behind ES #private fields and returns fresh LoginResult objects', async () => {
    const driver = new MockPageDriver()
    const interaction = new InteractionService(driver)
    const auth = new AuthService(driver, interaction)

    expect(Object.keys(auth)).toEqual([])
    expect(JSON.stringify(auth)).toBe('{}')

    const r1 = await auth.login({ email: 'invalid-email', password: '' })
    const r2 = await auth.login({ email: 'invalid-email', password: '' })
    expect(r1).not.toBe(r2)
    expect(r1).toMatchObject({ ok: false, status: 'invalid_credentials' })
  })

  it('detects already authenticated state without running login steps', async () => {
    const driver = new MockPageDriver({
      initialUrl: 'https://www.google.com/',
      visibleSelectors: ['a[href*="SignOutOptions"]'],
    })
    const interaction = new InteractionService(driver)
    const auth = new AuthService(driver, interaction, { uiUpdateDelayMs: 0 })

    const result = await auth.login({ email: 'user@example.com', password: 'secret-password' })
    expect(result).toMatchObject({ ok: true, status: 'already_authenticated' })
  })

  it('gives verificationScreen top priority and fails fast with captcha_required (zero wait/poll)', async () => {
    const driver = new MockPageDriver({
      initialUrl: 'https://accounts.google.com/',
      visibleSelectors: ['iframe[title="reCAPTCHA"]', '#identifierId'],
    })
    const interaction = new InteractionService(driver)
    const auth = new AuthService(driver, interaction, { uiUpdateDelayMs: 0 })

    const started = Date.now()
    const result = await auth.login({ email: 'user@example.com', password: 'secret-password' })
    const elapsedMs = Date.now() - started

    expect(result).toMatchObject({
      ok: false,
      status: 'captcha_required',
      step: 'verificationScreen',
    })
    expect(elapsedMs).toBeLessThan(1000)
  })

  it('completes email -> password -> RFC 6238 TOTP login without logging plaintext secrets', async () => {
    const events: ProgressEvent[] = []
    const logger = {
      debug: vi.fn(),
      info: vi.fn(),
      warn: vi.fn(),
      error: vi.fn(),
    }

    const driver = new MockPageDriver({
      initialUrl: 'https://www.google.com/',
      visibleSelectors: ['a[href*="accounts.google.com/ServiceLogin"]'],
      clickHandler: (selector) => {
        if (selector.includes('ServiceLogin')) {
          driver.visibleSelectors.clear()
          driver.visibleSelectors.add('#identifierId')
          driver.visibleSelectors.add('#identifierNext')
          driver.currentUrl = 'https://accounts.google.com/v3/signin/identifier'
          return
        }
        if (selector === '#identifierNext') {
          driver.visibleSelectors.clear()
          driver.visibleSelectors.add('input[type="password"]')
          driver.visibleSelectors.add('#passwordNext')
          return
        }
        if (selector === '#passwordNext') {
          driver.visibleSelectors.clear()
          driver.visibleSelectors.add('#totpPin')
          driver.visibleSelectors.add('#totpNext button')
          return
        }
        if (selector === '#totpNext button') {
          driver.visibleSelectors.clear()
          driver.visibleSelectors.add('a[href*="SignOutOptions"]')
          driver.currentUrl = 'https://myaccount.google.com/'
        }
      },
    })

    const interaction = new InteractionService(
      driver,
      {
        minTypingDelayMs: 0,
        maxTypingDelayMs: 0,
        minMouseMoveDurationMs: 0,
        maxMouseMoveDurationMs: 0,
      },
      { logger, onProgress: (event) => void events.push(event) },
    )

    const auth = new AuthService(driver, interaction, {
      logger,
      onProgress: (event) => void events.push(event),
      uiUpdateDelayMs: 0,
    })

    const totpSecret = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ'
    const password = 'VerySecret!Password#99'
    const customProvider = vi.fn().mockResolvedValue('987654')

    const result = await auth.login(
      { email: 'user@example.com', password, totpSecret },
      { totpProvider: customProvider },
    )

    expect(result).toMatchObject({ ok: true, status: 'authenticated' })
    expect(customProvider).toHaveBeenCalledWith(totpSecret)
    const typedText = driver.keyTypes.map((k) => k.text).join('')
    expect(typedText).toContain('user@example.com')
    expect(typedText).toContain(password)
    expect(typedText).toContain('987654')

    const serializedLogs = JSON.stringify({
      events,
      debug: logger.debug.mock.calls,
      info: logger.info.mock.calls,
      warn: logger.warn.mock.calls,
      error: logger.error.mock.calls,
    })
    expect(serializedLogs).not.toContain(password)
    expect(serializedLogs).not.toContain(totpSecret)
    expect(serializedLogs).not.toContain('987654')
  })

  it('detects Next-click failures and upstream email/password error banners', async () => {
    const driver = new MockPageDriver({
      initialUrl: 'https://accounts.google.com/',
      visibleSelectors: ['#identifierId', 'form #i8'],
      clickHandler: (selector) => {
        if (selector === '#identifierNext') {
          throw new Error('button missing')
        }
      },
    })
    driver.texts.set('form #i8', 'Could not find your Google Account')

    const interaction = new InteractionService(driver, {
      minTypingDelayMs: 0,
      maxTypingDelayMs: 0,
      minMouseMoveDurationMs: 0,
      maxMouseMoveDurationMs: 0,
    })
    const auth = new AuthService(driver, interaction, { uiUpdateDelayMs: 0 })

    const result = await auth.login(
      { email: 'missing@example.com', password: 'secret-password' },
      { maxRetries: 1 },
    )

    expect(result.ok).toBe(false)
    expect(result.status).toBe('auth_error')
  })

  it('returns two_factor_required, recovery_email_required, phone_verification_required, and aborted cleanly', async () => {
    const interactionOpts = {
      minTypingDelayMs: 0,
      maxTypingDelayMs: 0,
      minMouseMoveDurationMs: 0,
      maxMouseMoveDurationMs: 0,
    }

    const d2fa = new MockPageDriver({
      initialUrl: 'https://accounts.google.com/',
      visibleSelectors: ['#totpPin'],
    })
    const a2fa = new AuthService(d2fa, new InteractionService(d2fa, interactionOpts), {
      uiUpdateDelayMs: 0,
    })
    expect(await a2fa.login({ email: 'u@example.com', password: 'pw' })).toMatchObject({
      ok: false,
      status: 'two_factor_required',
    })

    const dRec = new MockPageDriver({
      initialUrl: 'https://accounts.google.com/',
      visibleSelectors: ['input[type="email"][name="knowledgePreregisteredEmailResponse"]'],
    })
    const aRec = new AuthService(dRec, new InteractionService(dRec, interactionOpts), {
      uiUpdateDelayMs: 0,
    })
    expect(await aRec.login({ email: 'u@example.com', password: 'pw' })).toMatchObject({
      ok: false,
      status: 'recovery_email_required',
    })

    const dPhone = new MockPageDriver({
      initialUrl: 'https://accounts.google.com/',
      visibleSelectors: ['#countryList'],
    })
    const aPhone = new AuthService(dPhone, new InteractionService(dPhone, interactionOpts), {
      uiUpdateDelayMs: 0,
    })
    expect(await aPhone.login({ email: 'u@example.com', password: 'pw' })).toMatchObject({
      ok: false,
      status: 'phone_verification_required',
    })

    const controller = new AbortController()
    controller.abort()
    expect(
      await aPhone.login(
        { email: 'u@example.com', password: 'pw' },
        { signal: controller.signal },
      ),
    ).toMatchObject({ ok: false, status: 'aborted' })
  })

  it('falls back to configured accountUrl instead of youtube.com on homeAddressSkipButton', async () => {
    const driver = new MockPageDriver({
      initialUrl: 'https://accounts.google.com/',
      visibleSelectors: ['div[data-existing-home] button[jsname="ZUkOIc"]'],
      clickHandler: (selector) => {
        if (selector.includes('ZUkOIc')) {
          throw new Error('not clickable')
        }
      },
      evaluateHandler: () => false,
      gotoHandler: (url) => {
        if (url === 'https://myaccount.google.com') {
          driver.visibleSelectors.clear()
          driver.visibleSelectors.add('a[href*="SignOutOptions"]')
        }
      },
    })
    driver.boxes.set('div[data-existing-home] button[jsname="ZUkOIc"]', null)
    const auth = new AuthService(driver, new InteractionService(driver), { uiUpdateDelayMs: 0 })
    const result = await auth.login({ email: 'u@example.com', password: 'pw' })

    expect(result).toMatchObject({ ok: true, status: 'authenticated' })
    expect(driver.gotos.some((g) => g.url.includes('youtube.com'))).toBe(false)
    expect(driver.gotos.some((g) => g.url === 'https://myaccount.google.com')).toBe(true)
  })

  it('uses built-in RFC 6238 TOTP when totpProvider is omitted, completes recovery email, and handles timeout', async () => {
    const driver = new MockPageDriver({
      initialUrl: 'https://accounts.google.com/',
      visibleSelectors: ['#totpPin', '#totpNext button'],
      clickHandler: (selector) => {
        if (selector === '#totpNext button') {
          driver.visibleSelectors.clear()
          driver.visibleSelectors.add('input[type="email"][name="knowledgePreregisteredEmailResponse"]')
          driver.visibleSelectors.add('button[aria-label="Save"]')
          return
        }
        if (selector === 'button[aria-label="Save"]') {
          driver.visibleSelectors.clear()
          driver.visibleSelectors.add('a[href*="SignOutOptions"]')
        }
      },
    })
    const interaction = new InteractionService(driver, {
      minTypingDelayMs: 0,
      maxTypingDelayMs: 0,
      minMouseMoveDurationMs: 0,
      maxMouseMoveDurationMs: 0,
    })
    const auth = new AuthService(driver, interaction, { uiUpdateDelayMs: 0 })

    const res = await auth.login({
      email: 'user@example.com',
      password: 'secret-password',
      totpSecret: 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ',
      recoveryEmail: 'backup@example.org',
    })
    expect(res).toMatchObject({ ok: true, status: 'authenticated' })
    const typed = driver.keyTypes.map((k) => k.text).join('')
    expect(typed).toContain('backup@example.org')
    expect(typed).toMatch(/\d{6}/)

    const timeoutDriver = new MockPageDriver({ initialUrl: 'https://accounts.google.com/' })
    const timeoutAuth = new AuthService(timeoutDriver, new InteractionService(timeoutDriver), {
      uiUpdateDelayMs: 0,
    })
    const timedOut = await timeoutAuth.login(
      { email: 'user@example.com', password: 'secret-password' },
      { timeoutMs: -1 },
    )
    expect(timedOut).toMatchObject({ ok: false, status: 'timeout' })
  })

  it('clicks verifyItsYouNextButton (not hidden input), rejects lookalike origin URLs, and retries failed checkPageRecoveryEmail clicks', async () => {
    const interactionOpts = {
      minTypingDelayMs: 0,
      maxTypingDelayMs: 0,
      minMouseMoveDurationMs: 0,
      maxMouseMoveDurationMs: 0,
    }

    // 1. Untrusted origin spoofing google.com in query or lookalike suffix must trigger goto(entryUrl)
    const originDriver = new MockPageDriver({
      initialUrl: 'https://evil.com/?q=google.com',
      gotoHandler: (url) => {
        if (url.startsWith('https://www.google.com')) {
          originDriver.visibleSelectors.add('a[href*="SignOutOptions"]')
        }
      },
    })
    const originAuth = new AuthService(
      originDriver,
      new InteractionService(originDriver, interactionOpts),
      { uiUpdateDelayMs: 0 },
    )
    expect(await originAuth.login({ email: 'u@example.com', password: 'pw' })).toMatchObject({
      ok: true,
      status: 'already_authenticated',
    })
    expect(originDriver.gotos.some((g) => g.url.startsWith('https://www.google.com'))).toBe(true)

    const lookalikeDriver = new MockPageDriver({
      initialUrl: 'https://google.com.evil.org/signin',
      gotoHandler: (url) => {
        if (url.startsWith('https://www.google.com')) {
          lookalikeDriver.visibleSelectors.add('a[href*="SignOutOptions"]')
        }
      },
    })
    const lookalikeAuth = new AuthService(
      lookalikeDriver,
      new InteractionService(lookalikeDriver, interactionOpts),
      { uiUpdateDelayMs: 0 },
    )
    expect(await lookalikeAuth.login({ email: 'u@example.com', password: 'pw' })).toMatchObject({
      ok: true,
      status: 'already_authenticated',
    })
    expect(lookalikeDriver.gotos.some((g) => g.url.startsWith('https://www.google.com'))).toBe(true)

    // 2. verifyItsYouScreen: hidden input count > 0 + visible verifyItsYouNextButton clicks verifyItsYouNextButton
    const verifyDriver = new MockPageDriver({
      initialUrl: 'https://accounts.google.com/v3/signin',
      visibleSelectors: ['[data-is-consent="false"] #identifierNext button[jsname="LgbsSe"]'],
      clickHandler: (selector) => {
        if (selector.includes('data-is-consent')) {
          verifyDriver.counts.delete('input[type="hidden"][id="identifierId"][name="identifier"]')
          verifyDriver.visibleSelectors.clear()
          verifyDriver.visibleSelectors.add('a[href*="SignOutOptions"]')
        }
      },
    })
    verifyDriver.counts.set('input[type="hidden"][id="identifierId"][name="identifier"]', 1)
    const verifyAuth = new AuthService(
      verifyDriver,
      new InteractionService(verifyDriver, interactionOpts),
      { uiUpdateDelayMs: 0 },
    )
    const verifyRes = await verifyAuth.login({ email: 'u@example.com', password: 'pw' })
    expect(verifyRes).toMatchObject({ ok: true, status: 'authenticated' })
    expect(verifyDriver.clicks.some((c) => c.selector.includes('data-is-consent'))).toBe(true)
    expect(verifyDriver.clicks.some((c) => c.selector.includes('type="hidden"'))).toBe(false)

    // 3. checkPageRecoveryEmail transient click failure should allow retry rather than locking out step
    let recoveryClicks = 0
    const recDriver = new MockPageDriver({
      initialUrl: 'https://accounts.google.com/challenge',
      visibleSelectors: ['div[data-challengetype="12"]'],
      clickHandler: (selector) => {
        if (selector === 'div[data-challengetype="12"]') {
          recoveryClicks += 1
          if (recoveryClicks === 1) {
            throw new Error('transient click failure')
          }
          recDriver.visibleSelectors.clear()
          recDriver.visibleSelectors.add('input[type="email"][name="knowledgePreregisteredEmailResponse"]')
          recDriver.visibleSelectors.add('button[aria-label="Save"]')
          return
        }
        if (selector === 'button[aria-label="Save"]') {
          recDriver.visibleSelectors.clear()
          recDriver.visibleSelectors.add('a[href*="SignOutOptions"]')
        }
      },
      evaluateHandler: () => false,
    })
    recDriver.boxes.set('div[data-challengetype="12"]', null)
    const recAuth = new AuthService(
      recDriver,
      new InteractionService(recDriver, interactionOpts),
      { uiUpdateDelayMs: 0, maxAuthRetries: 3 },
    )
    const recRes = await recAuth.login({
      email: 'u@example.com',
      password: 'pw',
      recoveryEmail: 'backup@example.org',
    })
    expect(recRes).toMatchObject({ ok: true, status: 'authenticated' })
    expect(recoveryClicks).toBeGreaterThanOrEqual(2)
  })
})
