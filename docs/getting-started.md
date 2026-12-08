# Getting Started with serpkit

This tutorial walks through installing `serpkit`, connecting a browser driver, running your first SERP collection and visit flow, and handling errors cleanly.

## Prerequisites

- Node.js `>= 20`
- Optional: `playwright-core >= 1.40.0` (only if you use `serpkit/playwright`)

## Step 1: Install

```bash
pnpm add serpkit
```

If you want to drive Chromium through Playwright:

```bash
pnpm add playwright-core
```

## Step 2: Create a `PageDriver`

### Option A: Wrap a Playwright `Page`

```ts
import { chromium } from 'playwright-core'
import { createSerpKit } from 'serpkit'
import { createPlaywrightDriver } from 'serpkit/playwright'

const browser = await chromium.launch({ headless: true })
const page = await browser.newPage()
const driver = createPlaywrightDriver(page)

const client = createSerpKit(driver, {
  targetId: 'session-01',
})
```

### Option B: Provide a Custom `PageDriver`

Root `serpkit` requires only three methods (`url`, `goto`, `evaluate`). Optional hooks (`isVisible`, `click`, `fill`, `mouse`, `keyboard`, `viewportSize`, `boundingBox`) unlock native driver primitives when available:

```ts
import { createSerpKit, type PageDriver } from 'serpkit'

const customDriver: PageDriver = {
  url: () => 'https://www.google.com/',
  goto: async (targetUrl) => {
    // Forward navigation to CDP, Electron WebContents, or a test stub
    void targetUrl
  },
  evaluate: async <T>(script: string, args: readonly unknown[] = []): Promise<T> => {
    void script
    void args
    return null as T
  },
}

const client = createSerpKit(customDriver)
void client
```

## Step 3: Collect SERP Results with Geo and Language Parameters

Use `serpkit/params` to resolve validated `gl` (country) and `hl` (language) codes:

```ts
import { findCountryByCode, findLanguageByCode } from 'serpkit/params'
import { SerpKitError, type SerpKit } from 'serpkit'

declare const client: SerpKit

const gl = findCountryByCode('us')?.code
const hl = findLanguageByCode('en')?.code

try {
  const results = await client.search.collectResults({
    keyword: 'typescript strict configuration',
    gl,
    hl,
    maxPages: 2,
    excludeSponsored: true,
  })
  console.log(results)
} catch (error: unknown) {
  if (error instanceof SerpKitError && error.code === 'CAPTCHA_REQUIRED') {
    console.warn('Search encountered a verification challenge and stopped immediately.')
  }
}
```

## Step 4: Scroll and Navigate Pages

```ts
import type { SerpKit } from 'serpkit'

declare const client: SerpKit

await client.page.visitUrl({
  url: 'https://example.com/documentation',
  referrer: 'google',
  scrollCount: 2,
  delay: { from: 1, to: 3 },
})

await client.page.scrollWithType({
  type: 'reading',
  count: 4,
  speed: 'medium',
})
```

## Step 5: Authenticate with Built-in RFC 6238 TOTP

```ts
import type { SerpKit } from 'serpkit'

declare const client: SerpKit

const result = await client.auth.login({
  email: 'user@example.com',
  password: process.env.ACCOUNT_PASSWORD ?? '',
  totpSecret: process.env.ACCOUNT_TOTP_SECRET,
  recoveryEmail: process.env.ACCOUNT_RECOVERY_EMAIL,
})

if (!result.ok) {
  console.warn(`Login stopped with status=${result.status} step=${result.step ?? 'none'}`)
}
```

For full symbol signatures, see the [API Reference](./api-reference.md).
