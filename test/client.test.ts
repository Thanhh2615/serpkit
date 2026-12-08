import { describe, expect, it } from 'vitest'
import type { ProgressEvent } from '../src/contracts/logger.js'
import { SerpKit, createSerpKit } from '../src/index.js'
import { MockPageDriver } from './helpers/mock-page.js'

describe('SerpKit facade client', () => {
  it('encapsulates internal fields with ES #private fields so JSON.stringify returns {}', () => {
    const driver = new MockPageDriver()
    const client = new SerpKit(driver)

    expect(Object.keys(client)).toEqual([])
    expect(JSON.stringify(client)).toBe('{}')
    expect(JSON.stringify(client.search)).toBe('{}')
    expect(JSON.stringify(client.page)).toBe('{}')
    expect(JSON.stringify(client.auth)).toBe('{}')
    expect(JSON.stringify(client.interaction)).toBe('{}')
  })

  it('preserves lazy service instances across targetId updates and forwards updated targetId', async () => {
    const events: ProgressEvent[] = []
    const driver = new MockPageDriver()
    const client = createSerpKit(driver, {
      targetId: 'acc-1',
      navigationTimeoutMs: 0,
      onProgress: (event) => void events.push(event),
    })

    const searchRef = client.search
    const pageRef = client.page
    const authRef = client.auth
    const interactionRef = client.interaction

    await client.page.visitUrl({
      url: 'https://example.com/first',
      scrollCount: 0,
      delay: { from: 0, to: 0 },
    })

    expect(client.targetId).toBe('acc-1')
    client.setTargetId('acc-2')
    expect(client.targetId).toBe('acc-2')

    expect(client.search).toBe(searchRef)
    expect(client.page).toBe(pageRef)
    expect(client.auth).toBe(authRef)
    expect(client.interaction).toBe(interactionRef)

    await client.page.visitUrl({
      url: 'https://example.com/second',
      scrollCount: 0,
      delay: { from: 0, to: 0 },
    })

    expect(events.some((e) => e.targetId === 'acc-1')).toBe(true)
    expect(events.some((e) => e.targetId === 'acc-2')).toBe(true)
  })
})
