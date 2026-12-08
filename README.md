# serpkit

Standalone, zero-runtime-dependency TypeScript SDK for configurable SERP search and extraction, human-paced browser interaction, and deterministic Google account authentication workflows.

## Highlights

- **Three isolated entrypoints** with tree-shakeable dual ESM/CJS builds and strict Node-pure `.d.ts` declarations:
  - `serpkit` - `SerpKit` OOP facade, `SearchService`, `PageService`, `AuthService`, `InteractionService`, built-in RFC 6238 TOTP, default profiles, and `PageDriver` contract.
  - `serpkit/playwright` - Optional `createPlaywrightDriver(page)` adapter (`playwright-core >= 1.40.0` is an optional peer dependency strictly isolated to this subpath).
  - `serpkit/params` - Lookup helpers and static tables for Google `gl` (`243` countries) and `hl` (`154` languages).
- **Zero runtime dependencies** - `dependencies: {}` using only standard Node.js built-ins (`node:crypto` for RFC 6238 TOTP).
- **Private state encapsulation** - `SerpKit`, `SearchService`, `PageService`, `AuthService`, and `InteractionService` store all fields in ES `#private` slots so `JSON.stringify(instance)` returns `'{}'`.
- **Fail-fast safety boundaries** - Never solves, polls, or waits out CAPTCHAs (`captcha_required` / `CAPTCHA_REQUIRED` returned immediately), never logs plaintext secrets or OTP codes, and matches SERP targets on strict domain boundaries.
- **Strict TypeScript** - Verified with `strict`, `exactOptionalPropertyTypes`, `noUncheckedIndexedAccess`, `noImplicitOverride`, and `skipLibCheck: false` in Node-only (`lib: ["ES2022"]`) consumers.

## Installation

```bash
pnpm add serpkit
# Or with npm:
npm install serpkit
```

Install `playwright-core` only when using `serpkit/playwright`:

```bash
pnpm add playwright-core
```

Requirements: Node.js `>= 20`.

## Quick Starts

### 1. Create a Client and Search SERP Results (`serpkit`)

```ts
import { createSerpKit, SerpKitError, type PageDriver } from 'serpkit'

declare const driver: PageDriver

const client = createSerpKit(driver, {
  targetId: 'worker-1',
})

try {
  const results = await client.search.collectResults({
    keyword: 'typescript sdk',
    gl: 'us',
    hl: 'en',
    maxPages: 2,
    excludeSponsored: true,
  })
  console.log(results)
} catch (error: unknown) {
  if (error instanceof SerpKitError && error.code === 'CAPTCHA_REQUIRED') {
    // Handle verification gate upstream without automated bypass
  }
}
```

### 2. Search and Visit a Target Domain Safely (`serpkit`)

```ts
import { SerpKit, type PageDriver } from 'serpkit'

declare const driver: PageDriver

const client = new SerpKit(driver)
const outcome = await client.search.searchAndVisit({
  keyword: 'serpkit documentation',
  targetUrl: 'example.com',
  maxPages: 2,
  repeat: 1,
})

if (outcome.status === 'captcha_required') {
  // Immediately stopped when /sorry or reCAPTCHA appeared
}
```

### 3. Page Navigation, Scrolling, and Authentication with RFC 6238 TOTP (`serpkit`)

```ts
import { SerpKit, generateTotp, type PageDriver } from 'serpkit'

declare const driver: PageDriver

const client = new SerpKit(driver)

await client.page.visitUrl({
  url: 'https://example.com/guide',
  referrer: 'google',
  scrollCount: 2,
})

await client.page.scrollWithType({
  type: 'reading',
  count: 3,
  speed: 'medium',
})

const loginResult = await client.auth.login({
  email: 'user@example.com',
  password: process.env.ACCOUNT_PASSWORD ?? '',
  totpSecret: process.env.ACCOUNT_TOTP_SECRET,
})

const oneOffCode = generateTotp('GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ')
void loginResult
void oneOffCode
```

### 4. Attach Playwright (`serpkit/playwright`) and Geo/Language Tables (`serpkit/params`)

```ts
import type { Page } from 'playwright-core'
import { createSerpKit } from 'serpkit'
import { createPlaywrightDriver } from 'serpkit/playwright'
import { findCountryByCode, findLanguageByCode } from 'serpkit/params'

declare const page: Page

const driver = createPlaywrightDriver(page)
const client = createSerpKit(driver)

const gl = findCountryByCode('us')?.code
const hl = findLanguageByCode('en')?.code
void client.search.gotoGoogle({ gl, hl })
```

## Architecture at a Glance

```mermaid
flowchart LR
    Caller["Caller"] --> Facade["SerpKit Facade (#private lazy services)"]
    Facade --> Search["SearchService"]
    Facade --> Page["PageService"]
    Facade --> Auth["AuthService (Deterministic FSM + RFC 6238 TOTP)"]
    Search --> Inter["InteractionService (Bezier #pointer + CSS/XPath)"]
    Page --> Inter
    Auth --> Inter
    Inter --> Seam{"PageDriver Seam"}
    Seam --> PW["serpkit/playwright (Optional playwright-core)"]
    Seam --> Custom["Custom CDP / Electron / Test Driver"]
```

## Package Exports

| Entrypoint | Format | Output | Declarations |
| --- | --- | --- | --- |
| `serpkit` | ESM (`import`) | `dist/index.js` (`87.59 KB`) | `dist/index.d.ts` (`30.70 KB`) |
| `serpkit` | CJS (`require`) | `dist/index.cjs` (`88.41 KB`) | `dist/index.d.cts` (`30.70 KB`) |
| `serpkit/playwright` | ESM (`import`) | `dist/playwright/index.js` (`4.17 KB`) | `dist/playwright/index.d.ts` (`3.94 KB`) |
| `serpkit/playwright` | CJS (`require`) | `dist/playwright/index.cjs` (`4.21 KB`) | `dist/playwright/index.d.cts` (`3.94 KB`) |
| `serpkit/params` | ESM (`import`) | `dist/params/index.js` (`19.59 KB`) | `dist/params/index.d.ts` (`1.25 KB`) |
| `serpkit/params` | CJS (`require`) | `dist/params/index.cjs` (`19.76 KB`) | `dist/params/index.d.cts` (`1.25 KB`) |

## Documentation

Browse the structured guides under [docs/README.md](./docs/README.md):

- [Getting Started](./docs/getting-started.md) - Tutorial for installing, wrapping a `PageDriver`, and running your first workflows.
- [API Reference](./docs/api-reference.md) - Complete reference for `serpkit`, `serpkit/playwright`, `serpkit/params`, services, contracts, and errors.
- [Architecture](./docs/architecture.md) - Design rationale for the `PageDriver` seam, `#private` state encapsulation, deterministic auth FSM, and safety boundaries.

Project policies and history:

- [Contributing Guide](./CONTRIBUTING.md)
- [Security Policy](./SECURITY.md)
- [Changelog](./CHANGELOG.md)

## Development

```bash
pnpm run typecheck   # Strict tsc --noEmit on src/ and test/ (tsconfig.test.json)
pnpm run lint        # ESLint 10 (max-depth: 4, zero any, no-console)
pnpm run build       # Dual ESM/CJS bundles and .d.ts/.d.cts declarations
pnpm test            # Vitest offline unit & package-hygiene suite
```

## License

This project is licensed under [AGPL-3.0-only](./LICENSE).
