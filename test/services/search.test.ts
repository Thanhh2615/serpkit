import { describe, expect, it } from 'vitest'
import { DEFAULT_SEARCH_PROFILE } from '../../src/profiles/defaults.js'
import { InteractionService } from '../../src/services/interaction.js'
import { PageService } from '../../src/services/page.js'
import {
  EXTRACT_CANDIDATE_LINKS_SCRIPT,
  EXTRACT_RESULTS_SCRIPT,
} from '../../src/services/search-parser.js'
import { SearchService } from '../../src/services/search.js'
import { MockPageDriver } from '../helpers/mock-page.js'

describe('SearchService', () => {
  it('stores all state behind ES #private fields and exposes zero decoy-click methods', () => {
    const driver = new MockPageDriver()
    const interaction = new InteractionService(driver)
    const page = new PageService(driver, interaction)
    const search = new SearchService(driver, interaction, page)

    expect(Object.keys(search)).toEqual([])
    expect(JSON.stringify(search)).toBe('{}')
    expect('clickDecoyResults' in search).toBe(false)
  })

  it('builds and navigates Google URLs with encoded gl and hl parameters', async () => {
    const driver = new MockPageDriver()
    const interaction = new InteractionService(driver, {
      minActionDelayMs: 0,
      maxActionDelayMs: 0,
    })
    const page = new PageService(driver, interaction)
    const search = new SearchService(driver, interaction, page, { uiUpdateDelayMs: 0 })

    expect(search.buildSearchUrl({ keyword: 'c++ & node', gl: 'US', hl: 'en' })).toBe(
      'https://www.google.com/search?q=c%2B%2B+%26+node&gl=us&hl=en',
    )

    await search.gotoGoogle({ gl: 'JP', hl: 'ja' })
    expect(driver.gotos[0]?.url).toBe('https://www.google.com/?gl=jp&hl=ja')
  })

  it('collects deduplicated organic results with 1-based pages and sponsored filtering', async () => {
    let pageCalls = 0
    const driver = new MockPageDriver({
      visibleSelectors: ['#rso', 'a#pnnext'],
      clickHandler: (selector) => {
        if (selector === 'a#pnnext') {
          driver.currentUrl = 'https://www.google.com/search?q=serpkit&start=10'
        }
      },
      evaluateHandler: (script) => {
        if (!script.includes('sponsoredContainers')) {
          return []
        }
        pageCalls += 1
        if (pageCalls === 1) {
          return [
            {
              title: 'Sponsored Ad',
              link: 'https://ads.example.org/promo',
              snippet: 'Ad copy',
              sponsored: true,
            },
            {
              title: 'Example Docs',
              link: 'https://www.google.com/url?q=https%3A%2F%2Fdocs.example.com%2Fintro&sa=U',
              snippet: 'Intro guide',
              sponsored: false,
            },
            {
              title: 'Duplicate Example Docs',
              link: 'https://docs.example.com/intro',
              snippet: 'Duplicate container match',
              sponsored: false,
            },
          ]
        }
        return [
          {
            title: 'Page Two Guide',
            link: 'https://example.org/page-two',
            snippet: 'Second page result',
            sponsored: false,
          },
        ]
      },
    })

    const interaction = new InteractionService(driver, {
      minActionDelayMs: 0,
      maxActionDelayMs: 0,
      minMouseMoveDurationMs: 0,
      maxMouseMoveDurationMs: 0,
    })
    const page = new PageService(driver, interaction)
    const search = new SearchService(driver, interaction, page, { uiUpdateDelayMs: 0 })

    const results = await search.collectResults({
      keyword: 'serpkit',
      maxPages: 2,
      delay: { from: 0, to: 0 },
    })

    expect(results).toEqual([
      {
        title: 'Example Docs',
        link: 'https://docs.example.com/intro',
        snippet: 'Intro guide',
        rankInPage: 1,
        page: 1,
      },
      {
        title: 'Page Two Guide',
        link: 'https://example.org/page-two',
        snippet: 'Second page result',
        rankInPage: 1,
        page: 2,
      },
    ])

    pageCalls = 0
    const withAds = await search.collectResults({
      keyword: 'serpkit',
      maxPages: 1,
      excludeSponsored: false,
      delay: { from: 0, to: 0 },
    })
    expect(withAds).toHaveLength(2)
    expect(withAds[0]?.title).toBe('Sponsored Ad')
  })

  it('throws CAPTCHA_REQUIRED immediately when /sorry or reCAPTCHA appears during collectResults', async () => {
    const driver = new MockPageDriver({
      gotoHandler: () => {
        driver.currentUrl = 'https://www.google.com/sorry/index?continue=https://www.google.com/'
      },
    })
    const interaction = new InteractionService(driver)
    const page = new PageService(driver, interaction)
    const search = new SearchService(driver, interaction, page, { uiUpdateDelayMs: 0 })

    await expect(search.collectResults({ keyword: 'test' })).rejects.toMatchObject({
      code: 'CAPTCHA_REQUIRED',
    })
  })

  it('preserves maxPages across repeat iterations and enforces domain boundary in searchAndVisit', async () => {
    let runPage = 0
    const clickedLinks: string[] = []
    const driver = new MockPageDriver({
      visibleSelectors: ['textarea[name="q"]', 'a#pnnext'],
      gotoHandler: () => {
        runPage = 1
      },
      clickHandler: (selector) => {
        if (selector === 'a#pnnext') {
          runPage += 1
          driver.visibleSelectors.add('a[href="https://docs.example.com/target"]')
          return
        }
        if (selector.includes('a[href')) {
          clickedLinks.push(selector)
        }
      },
      evaluateHandler: (script) => {
        if (script.includes('candidateLinks')) {
          if (runPage === 1) {
            return ['https://evil-example.com/trap']
          }
          return ['https://docs.example.com/target']
        }
        return false
      },
    })
    driver.keyPresses.length = 0

    const interaction = new InteractionService(driver, {
      minTypingDelayMs: 0,
      maxTypingDelayMs: 0,
      minMouseMoveDurationMs: 0,
      maxMouseMoveDurationMs: 0,
      minActionDelayMs: 0,
      maxActionDelayMs: 0,
    })
    const page = new PageService(driver, interaction)
    const search = new SearchService(driver, interaction, page, { uiUpdateDelayMs: 0 })

    const outcome = await search.searchAndVisit({
      keyword: 'example guide',
      targetUrl: 'example.com',
      repeat: 2,
      maxPages: 2,
      typingSpeedMs: 0,
      scrollAfterVisit: false,
      delay: { from: 0, to: 0 },
    })

    expect(outcome.ok).toBe(true)
    expect(outcome.status).toBe('found')
    expect(outcome.attempts).toBe(2)
    expect(outcome.matchedUrl).toBe('https://docs.example.com/target')
    expect(clickedLinks).toHaveLength(2)
    expect(clickedLinks.every((sel) => !sel.includes('evil-example.com'))).toBe(true)
  })

  it('returns status captcha_required immediately without waiting when reCAPTCHA appears in searchAndVisit', async () => {
    const driver = new MockPageDriver({
      visibleSelectors: ['textarea[name="q"]', 'iframe[title="reCAPTCHA"]'],
    })
    const interaction = new InteractionService(driver, {
      minTypingDelayMs: 0,
      maxTypingDelayMs: 0,
    })
    const page = new PageService(driver, interaction)
    const search = new SearchService(driver, interaction, page, { uiUpdateDelayMs: 0 })

    const outcome = await search.searchAndVisit({
      keyword: 'blocked query',
      targetUrl: 'example.com',
      typingSpeedMs: 0,
    })

    expect(outcome.ok).toBe(false)
    expect(outcome.status).toBe('captcha_required')
  })

  it('deduplicates normalized URLs across pages and excludes #bottomads in EXTRACT_RESULTS_SCRIPT', async () => {
    let pageCalls = 0
    const driver = new MockPageDriver({
      visibleSelectors: ['#rso', 'a#pnnext'],
      evaluateHandler: (script) => {
        if (!script.includes('sponsoredContainers')) {
          return []
        }
        pageCalls += 1
        if (pageCalls === 1) {
          return [
            { title: 'Shared Result', link: 'https://example.com/shared', snippet: 'Page 1', sponsored: false },
            { title: 'First Unique', link: 'https://example.com/first', snippet: 'Unique 1', sponsored: false },
          ]
        }
        return [
          { title: 'Shared Again', link: 'https://example.com/shared', snippet: 'Dup on p2', sponsored: false },
          { title: 'Second Unique', link: 'https://example.com/second', snippet: 'Unique 2', sponsored: false },
        ]
      },
    })
    const interaction = new InteractionService(driver, { minActionDelayMs: 0, maxActionDelayMs: 0, minMouseMoveDurationMs: 0, maxMouseMoveDurationMs: 0 })
    const search = new SearchService(driver, interaction, new PageService(driver, interaction), { uiUpdateDelayMs: 0 })

    const results = await search.collectResults({ keyword: 'dedup', maxPages: 2, delay: { from: 0, to: 0 } })
    expect(results).toEqual([
      { title: 'Shared Result', link: 'https://example.com/shared', snippet: 'Page 1', rankInPage: 1, page: 1 },
      { title: 'First Unique', link: 'https://example.com/first', snippet: 'Unique 1', rankInPage: 2, page: 1 },
      { title: 'Second Unique', link: 'https://example.com/second', snippet: 'Unique 2', rankInPage: 1, page: 2 },
    ])

    expect(DEFAULT_SEARCH_PROFILE.sponsoredContainers).toContain('#bottomads')

    interface FakeEl {
      readonly textContent: string
      readonly href: string
      readonly tagName: string
      readonly parentElement: FakeEl | null
      readonly matches: (sel: string) => boolean
      readonly closest: (sel: string) => FakeEl | null
      readonly querySelector: (sel: string) => FakeEl | null
      readonly querySelectorAll: (sel: string) => FakeEl[]
      readonly getAttribute: (name: string) => string | null
      readonly getBoundingClientRect: () => { width: number; height: number }
      readonly getClientRects: () => unknown[]
    }
    const makeAnchor = (href: string, inAd: boolean, visible: boolean): FakeEl => ({
      textContent: 'Title',
      href,
      tagName: 'A',
      parentElement: null,
      matches: () => false,
      closest: (sel) => (inAd && sel === '#bottomads' ? ({} as FakeEl) : null),
      querySelector: () => null,
      querySelectorAll: () => [],
      getAttribute: (name) => (name === 'href' ? href : null),
      getBoundingClientRect: () => (visible ? { width: 100, height: 20 } : { width: 0, height: 0 }),
      getClientRects: () => (visible ? [{}] : []),
    })
    const bottomAdAnchor = makeAnchor('https://ad.example.com/deal', true, true)
    const hiddenAnchor = makeAnchor('https://hidden.example.com/item', false, false)
    const organicAnchor = makeAnchor('https://organic.example.com/guide', false, true)
    const bottomAdCard: FakeEl = {
      textContent: 'Ad card',
      href: '',
      tagName: 'DIV',
      parentElement: null,
      matches: (sel) => sel === '#bottomads',
      closest: (sel) => (sel === '#bottomads' ? bottomAdCard : null),
      querySelector: (sel) => (sel === 'h3' ? { ...bottomAdAnchor, tagName: 'H3' } : sel === 'a' || sel === 'a[href]' ? bottomAdAnchor : null),
      querySelectorAll: () => [],
      getAttribute: () => null,
      getBoundingClientRect: () => ({ width: 100, height: 20 }),
      getClientRects: () => [{}],
    }

    const extractFn = new Function(
      'document',
      'window',
      `return (${EXTRACT_RESULTS_SCRIPT});`,
    ) as (
      doc: unknown,
      win: unknown,
    ) => (payload: unknown) => Array<{ sponsored: boolean; link: string }>
    const extracted = extractFn(
      { querySelectorAll: (sel: string) => (sel === '.g' ? [bottomAdCard] : []) },
      { getComputedStyle: () => ({ display: 'block', visibility: 'visible' }) },
    )({
      resultSets: [{ container: '.g', title: 'h3', snippet: '.VwiC3b' }],
      altSnippets: [],
      sponsoredContainers: DEFAULT_SEARCH_PROFILE.sponsoredContainers,
    })
    expect(extracted[0]?.sponsored).toBe(true)

    const linksFn = new Function(
      'document',
      'window',
      `return (${EXTRACT_CANDIDATE_LINKS_SCRIPT});`,
    ) as (doc: unknown, win: unknown) => (payload: unknown) => string[]
    const links = linksFn(
      { querySelectorAll: () => [bottomAdAnchor, hiddenAnchor, organicAnchor] },
      { getComputedStyle: () => ({ display: 'block', visibility: 'visible' }) },
    )({ sponsoredContainers: DEFAULT_SEARCH_PROFILE.sponsoredContainers, excludeSponsored: true })
    expect(links).toEqual(['https://organic.example.com/guide'])
  })

  it('evaluates candidate links only once per match in searchAndVisit', async () => {
    let candidateEvalCount = 0
    const driver = new MockPageDriver({
      visibleSelectors: ['textarea[name="q"]', 'a[href="https://docs.example.com/guide"]'],
      evaluateHandler: (script) => {
        if (script.includes('candidateLinks')) {
          candidateEvalCount += 1
          return ['https://docs.example.com/guide']
        }
        return []
      },
    })
    const interaction = new InteractionService(driver, {
      minTypingDelayMs: 0,
      maxTypingDelayMs: 0,
      minMouseMoveDurationMs: 0,
      maxMouseMoveDurationMs: 0,
      minActionDelayMs: 0,
      maxActionDelayMs: 0,
    })
    const search = new SearchService(driver, interaction, new PageService(driver, interaction), {
      uiUpdateDelayMs: 0,
    })
    const res = await search.searchAndVisit({
      keyword: 'guide',
      targetUrl: 'docs.example.com',
      repeat: 1,
      maxPages: 1,
      typingSpeedMs: 0,
      scrollAfterVisit: false,
    })
    expect(res.ok).toBe(true)
    expect(candidateEvalCount).toBe(1)
  })

  it('rejects non-http profile baseUrl in gotoGoogle', async () => {
    const driver = new MockPageDriver()
    const interaction = new InteractionService(driver)
    const search = new SearchService(driver, interaction, new PageService(driver, interaction), {
      profile: { baseUrl: 'javascript:alert(1)' },
    })

    await expect(search.gotoGoogle()).rejects.toMatchObject({ code: 'INVALID_URL' })
    expect(driver.gotos).toEqual([])
  })
})
