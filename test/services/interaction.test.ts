import { describe, expect, it, vi } from 'vitest'
import type { ProgressEvent } from '../../src/contracts/logger.js'
import { InteractionService } from '../../src/services/interaction.js'
import { MockPageDriver } from '../helpers/mock-page.js'

describe('InteractionService', () => {
  it('stores all state in ES #private fields so JSON.stringify returns {}', () => {
    const driver = new MockPageDriver()
    const interaction = new InteractionService(driver, {
      minTypingDelayMs: 0,
      maxTypingDelayMs: 0,
      minMouseMoveDurationMs: 0,
      maxMouseMoveDurationMs: 0,
      minActionDelayMs: 0,
      maxActionDelayMs: 0,
    })
    expect(Object.keys(interaction)).toEqual([])
    expect(JSON.stringify(interaction)).toBe('{}')
  })

  it('tracks pointer internally across Bezier mouse moves without evaluating window.__mouseX', async () => {
    const driver = new MockPageDriver()
    const interaction = new InteractionService(driver, {
      minMouseMoveDurationMs: 0,
      maxMouseMoveDurationMs: 0,
    })

    await interaction.moveMouse(240, 180, { steps: 5, addNoise: false, durationMs: 0 })
    expect(driver.mouseMoves.length).toBe(6)
    expect(driver.mouseMoves[0]).toMatchObject({ x: 0, y: 0 })
    expect(driver.mouseMoves[driver.mouseMoves.length - 1]).toMatchObject({ x: 240, y: 180 })
    expect(driver.evaluations.some((entry) => entry.script.includes('__mouseX'))).toBe(false)

    await interaction.moveMouse(400, 300, { steps: 4, addNoise: false, durationMs: 0 })
    expect(driver.mouseMoves[6]).toMatchObject({ x: 240, y: 180 })
    expect(driver.mouseMoves[driver.mouseMoves.length - 1]).toMatchObject({ x: 400, y: 300 })
  })

  it('routes CSS vs XPath selectors cleanly in evaluate fallbacks with zero TypeScript casts', async () => {
    const driver = new MockPageDriver({
      evaluateHandler: (script, args) => {
        if (script.includes('document.evaluate')) {
          return true
        }
        return args[0] === '#visible-btn'
      },
    })
    const interaction = new InteractionService(driver.toMinimalDriver())

    const foundCss = await interaction.findVisibleSelector(['#missing', '#visible-btn'])
    expect(foundCss).toBe('#visible-btn')

    const foundXpath = await interaction.findVisibleSelector(['//button[contains(., "Next")]'])
    expect(foundXpath).toBe('//button[contains(., "Next")]')

    for (const evaluation of driver.evaluations) {
      expect(evaluation.script).not.toContain(' as HTMLElement')
      expect(evaluation.script).not.toContain(' as Element')
    }
  })

  it('falls back through force click and boundingBox mouse click when direct click fails', async () => {
    let attempts = 0
    const driver = new MockPageDriver({
      visibleSelectors: ['#submit-btn'],
      clickHandler: () => {
        attempts += 1
        throw new Error('intercepted')
      },
    })
    const interaction = new InteractionService(driver, {
      minMouseMoveDurationMs: 0,
      maxMouseMoveDurationMs: 0,
    })

    const clicked = await interaction.click(['#submit-btn'], {
      moveFirst: false,
      waitAfterClickMs: 0,
    })
    expect(clicked).toBe(true)
    expect(attempts).toBe(2)
    expect(driver.mouseClicks).toHaveLength(1)
  })

  it('fills secret inputs without typo simulation, password-type toggling, or plaintext logging', async () => {
    const events: ProgressEvent[] = []
    const logger = {
      debug: vi.fn(),
      info: vi.fn(),
      warn: vi.fn(),
      error: vi.fn(),
    }
    const driver = new MockPageDriver({
      visibleSelectors: ['input[type="password"]'],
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

    const filled = await interaction.fill(['input[type="password"]'], 'S3cret!Pass#2026', {
      delayBeforeTypeMs: 0,
      delayMs: 0,
      simulateTypos: true,
      typoProbability: 1,
      secret: true,
    })

    expect(filled).toBe(true)
    expect(driver.keyTypes.map((k) => k.text).join('')).toBe('S3cret!Pass#2026')
    expect(driver.evaluations.some((entry) => entry.script.includes('type'))).toBe(false)
    expect(JSON.stringify(events)).not.toContain('S3cret!Pass#2026')
    expect(JSON.stringify(logger.info.mock.calls)).not.toContain('S3cret!Pass#2026')
    expect(JSON.stringify(logger.debug.mock.calls)).not.toContain('S3cret!Pass#2026')
  })

  it('scrolls via wheel or evaluate fallback and aborts promptly via AbortSignal', async () => {
    const driver = new MockPageDriver()
    const interaction = new InteractionService(driver, {
      minActionDelayMs: 0,
      maxActionDelayMs: 0,
    })

    await interaction.scroll({ direction: 'down', count: 2, amount: 150, smooth: false, speed: 'fast' })
    expect(driver.wheels.length).toBe(2)
    expect(driver.wheels.every((w) => w.deltaY > 0)).toBe(true)

    const minimalDriver = new MockPageDriver()
    const minimalInteraction = new InteractionService(minimalDriver.toMinimalDriver())
    await minimalInteraction.scroll({ direction: 'up', count: 1, amount: 120, smooth: false })
    expect(minimalDriver.evaluations.some((e) => e.script.includes('scrollBy'))).toBe(true)

    const controller = new AbortController()
    controller.abort()
    await expect(interaction.scroll({ count: 1, signal: controller.signal })).rejects.toMatchObject({
      code: 'ABORTED',
    })
  })

  it('skips missing selectors via count() in getText and polls up to timeoutMs in findVisibleSelector', async () => {
    const driver = new MockPageDriver()
    driver.texts.set('#present', 'Banner message')
    const textContentSpy = vi.spyOn(driver, 'textContent')

    const interaction = new InteractionService(driver)
    const missingText = await interaction.getText(['#missing-1', '#missing-2'])
    expect(missingText).toBeNull()
    expect(textContentSpy).not.toHaveBeenCalled()

    driver.visibleSelectors.add('#present')
    expect(await interaction.getText(['#missing-1', '#present'])).toBe('Banner message')
    expect(textContentSpy).toHaveBeenCalledTimes(1)

    let checks = 0
    const pollingDriver = new MockPageDriver({
      isVisibleHandler: () => {
        checks += 1
        return checks >= 3
      },
    })
    const pollingInteraction = new InteractionService(pollingDriver)
    const found = await pollingInteraction.findVisibleSelector(['#delayed'], { timeoutMs: 400 })
    expect(found).toBe('#delayed')
    expect(checks).toBeGreaterThanOrEqual(3)
  })

  it('keeps simulated typos strictly within printable ASCII and skips space characters', async () => {
    const driver = new MockPageDriver()
    const interaction = new InteractionService(driver, {
      minTypingDelayMs: 0,
      maxTypingDelayMs: 0,
    })
    const randomSpy = vi.spyOn(Math, 'random').mockImplementation(() => 0.1)
    try {
      await interaction.type(' ~!', {
        simulateTypos: true,
        typoProbability: 1,
        delayMs: 0,
      })
    } finally {
      randomSpy.mockRestore()
    }

    const typedChars = driver.keyTypes.map((k) => k.text)
    expect(typedChars.every((ch) => ch.charCodeAt(0) >= 0x20 && ch.charCodeAt(0) <= 0x7e)).toBe(true)
    expect(typedChars.filter((ch) => ch.charCodeAt(0) === 0x1f || ch.charCodeAt(0) === 0x7f)).toEqual([])
  })
})
