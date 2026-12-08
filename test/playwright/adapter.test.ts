import type { Page } from 'playwright-core'
import { describe, expect, it, vi } from 'vitest'
import { createPlaywrightDriver } from '../../src/playwright/index.js'

describe('serpkit/playwright adapter', () => {
  it('wraps a Playwright Page into a minimal PageDriver cleanly', async () => {
    const locatorStub = {
      first: vi.fn(),
      count: vi.fn().mockResolvedValue(2),
      isVisible: vi.fn().mockResolvedValue(true),
      click: vi.fn().mockResolvedValue(undefined),
      fill: vi.fn().mockResolvedValue(undefined),
      focus: vi.fn().mockResolvedValue(undefined),
      boundingBox: vi.fn().mockResolvedValue({ x: 10, y: 20, width: 30, height: 40 }),
      scrollIntoViewIfNeeded: vi.fn().mockResolvedValue(undefined),
      textContent: vi.fn().mockResolvedValue('Example Text'),
      getAttribute: vi.fn().mockResolvedValue('https://example.com'),
    }
    locatorStub.first.mockReturnValue(locatorStub)

    const fakePage = {
      url: vi.fn().mockReturnValue('https://www.google.com/search?q=test'),
      goto: vi.fn().mockResolvedValue(null),
      evaluate: vi.fn(async (fn: (arg: { s: string; a: readonly unknown[] }) => unknown, arg: { s: string; a: readonly unknown[] }) =>
        fn(arg),
      ),
      waitForLoadState: vi.fn().mockResolvedValue(undefined),
      goBack: vi.fn().mockResolvedValue(null),
      viewportSize: vi.fn().mockReturnValue({ width: 1280, height: 720 }),
      locator: vi.fn().mockReturnValue(locatorStub),
      mouse: {
        move: vi.fn().mockResolvedValue(undefined),
        click: vi.fn().mockResolvedValue(undefined),
        wheel: vi.fn().mockResolvedValue(undefined),
      },
      keyboard: {
        type: vi.fn().mockResolvedValue(undefined),
        press: vi.fn().mockResolvedValue(undefined),
        down: vi.fn().mockResolvedValue(undefined),
        up: vi.fn().mockResolvedValue(undefined),
      },
    }

    const driver = createPlaywrightDriver(fakePage as unknown as Page)

    expect(driver.url()).toBe('https://www.google.com/search?q=test')
    await driver.goto('https://example.com', { timeoutMs: 5000, waitUntil: 'domcontentloaded', referer: 'https://www.google.com/' })
    expect(fakePage.goto).toHaveBeenCalledWith('https://example.com', {
      timeout: 5000,
      waitUntil: 'domcontentloaded',
      referer: 'https://www.google.com/',
    })

    const sum = await driver.evaluate<number, [number, number]>('(a, b) => a + b', [2, 3])
    expect(sum).toBe(5)

    await driver.waitForLoadState?.('networkidle', { timeoutMs: 3000 })
    expect(fakePage.waitForLoadState).toHaveBeenCalledWith('networkidle', { timeout: 3000 })

    expect(await driver.isVisible?.('#btn', { timeoutMs: 200 })).toBe(true)
    expect(await driver.count?.('#btn')).toBe(2)
    await driver.click?.('#btn', { timeoutMs: 1000, force: true, delayMs: 25 })
    expect(locatorStub.click).toHaveBeenCalledWith({ timeout: 1000, force: true, delay: 25 })

    await driver.fill?.('#input', 'hello', { timeoutMs: 400 })
    expect(locatorStub.fill).toHaveBeenCalledWith('hello', { timeout: 400 })

    expect(await driver.boundingBox?.('#btn')).toEqual({ x: 10, y: 20, width: 30, height: 40 })
    expect(await driver.textContent?.('#btn')).toBe('Example Text')
    expect(await driver.getAttribute?.('#btn', 'href')).toBe('https://example.com')

    locatorStub.count.mockResolvedValueOnce(0)
    expect(await driver.textContent?.('#missing')).toBeNull()
    expect(locatorStub.textContent).toHaveBeenCalledTimes(1)

    locatorStub.count.mockResolvedValueOnce(0)
    expect(await driver.getAttribute?.('#missing', 'href')).toBeNull()
    expect(locatorStub.getAttribute).toHaveBeenCalledTimes(1)

    locatorStub.count.mockResolvedValueOnce(0)
    expect(await driver.boundingBox?.('#missing')).toBeNull()
    expect(locatorStub.boundingBox).toHaveBeenCalledTimes(1)

    await driver.mouse?.move(10, 20, { steps: 3 })
    await driver.mouse?.click(10, 20, { button: 'left', clickCount: 1, delayMs: 15 })
    await driver.mouse?.wheel(0, 120)
    await driver.keyboard?.type('hi', { delayMs: 10 })
    await driver.keyboard?.press('Enter', { delayMs: 5 })
    await driver.keyboard?.down?.('Shift')
    await driver.keyboard?.up?.('Shift')
    await driver.goBack?.({ timeoutMs: 2500, waitUntil: 'load' })
    expect(driver.viewportSize?.()).toEqual({ width: 1280, height: 720 })
    await driver.focus?.('#btn', { timeoutMs: 300 })
    await driver.scrollIntoView?.('#btn', { timeoutMs: 400 })
    expect(fakePage.mouse.wheel).toHaveBeenCalledWith(0, 120)
    expect(fakePage.keyboard.type).toHaveBeenCalledWith('hi', { delay: 10 })
    expect(fakePage.keyboard.down).toHaveBeenCalledWith('Shift')
    expect(fakePage.keyboard.up).toHaveBeenCalledWith('Shift')
    expect(fakePage.goBack).toHaveBeenCalledWith({ timeout: 2500, waitUntil: 'load' })
    expect(locatorStub.focus).toHaveBeenCalledWith({ timeout: 300 })
    expect(locatorStub.scrollIntoViewIfNeeded).toHaveBeenCalledWith({ timeout: 400 })
  })
})
