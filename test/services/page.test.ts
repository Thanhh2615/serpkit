import { describe, expect, it, vi } from 'vitest'
import { InteractionService } from '../../src/services/interaction.js'
import { PageService } from '../../src/services/page.js'
import { MockPageDriver } from '../helpers/mock-page.js'

describe('PageService', () => {
  it('stores internal collaborators behind ES #private fields', () => {
    const driver = new MockPageDriver()
    const interaction = new InteractionService(driver)
    const page = new PageService(driver, interaction)
    expect(Object.keys(page)).toEqual([])
    expect(JSON.stringify(page)).toBe('{}')
  })

  it('validates target URLs, resolves preset referrers, and visits across repeat count', async () => {
    const driver = new MockPageDriver()
    const interaction = new InteractionService(driver, {
      minActionDelayMs: 0,
      maxActionDelayMs: 0,
    })
    const page = new PageService(driver, interaction, { navigationTimeoutMs: 0 })

    await expect(page.visitUrl({ url: 'javascript:alert(1)' })).rejects.toMatchObject({
      code: 'INVALID_URL',
    })
    await expect(
      page.visitUrl({ url: 'https://example.com/article', referrer: 'constructor' }),
    ).rejects.toMatchObject({ code: 'INVALID_URL' })
    await expect(
      page.visitUrl({ url: 'https://example.com/article', referrer: 'toString' }),
    ).rejects.toMatchObject({ code: 'INVALID_URL' })

    await page.visitUrl({
      url: 'https://example.com/article',
      repeat: 2,
      referrer: 'google',
      scrollCount: 1,
      delay: { from: 0, to: 0 },
    })

    expect(driver.gotos).toHaveLength(2)
    expect(driver.gotos[0]?.options?.referer).toBe('https://www.google.com/')
    expect(driver.wheels.length).toBeGreaterThanOrEqual(2)
  })

  it('actually scrolls downward in reading mode (fixing legacy reading no-op bug)', async () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.1)
    const driver = new MockPageDriver()
    const interaction = new InteractionService(driver, {
      minActionDelayMs: 0,
      maxActionDelayMs: 0,
    })
    const page = new PageService(driver, interaction)

    await page.scrollWithType({
      count: 2,
      type: 'reading',
      speed: 'fast',
      delayBetween: { from: 0, to: 0 },
    })

    expect(driver.wheels.length).toBeGreaterThan(0)
    expect(driver.wheels.every((w) => w.deltaY > 0)).toBe(true)
  })

  it('supports scrollToTop, scrollToBottom, and viewport-safe moveMouseRandom', async () => {
    const driver = new MockPageDriver({ viewport: { width: 1000, height: 800 } })
    const interaction = new InteractionService(driver, {
      minMouseMoveDurationMs: 0,
      maxMouseMoveDurationMs: 0,
    })
    const page = new PageService(driver, interaction)

    await page.scrollToBottom()
    await page.scrollToTop()
    expect(driver.evaluations.some((e) => e.script.includes('scrollHeight'))).toBe(true)
    expect(driver.evaluations.some((e) => e.script.includes('scrollTo(0, 0)'))).toBe(true)

    await page.moveMouseRandom()
    const lastMove = driver.mouseMoves.at(-1)
    expect(lastMove).toBeDefined()
    expect(lastMove?.x).toBeGreaterThanOrEqual(50)
    expect(lastMove?.x).toBeLessThanOrEqual(950)

    driver.viewport = null
    await expect(page.moveMouseRandom()).resolves.toBeNull()
  })
})
