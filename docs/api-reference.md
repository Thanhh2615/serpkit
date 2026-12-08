# API Reference

## Entrypoints

| Subpath | Purpose | Peer Requirements |
| --- | --- | --- |
| `serpkit` | `SerpKit`, `createSerpKit`, services, contracts, profiles, utilities, `SerpKitError` | None (`dependencies: {}`) |
| `serpkit/playwright` | `createPlaywrightDriver(page)` | Optional `playwright-core >= 1.40.0` |
| `serpkit/params` | `GOOGLE_COUNTRIES` (`243`), `GOOGLE_LANGUAGES` (`154`), lookup helpers | None |

---

## `SerpKit` (`serpkit`)

```ts
class SerpKit {
  constructor(driver: PageDriver, options?: SerpKitOptions)
  get targetId(): string | undefined
  setTargetId(targetId: string | undefined): this
  get searchProfile(): SearchProfile
  get authProfile(): AuthProfile
  get interaction(): InteractionService
  get page(): PageService
  get search(): SearchService
  get auth(): AuthService
}

function createSerpKit(driver: PageDriver, options?: SerpKitOptions): SerpKit
```

- All internal state uses ES `#private` fields (`JSON.stringify(client) === '{}'`).
- `setTargetId(id)` updates the target identifier dynamically without recreating lazy services.

### `SerpKitOptions`

| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `targetId` | `string \| undefined` | `undefined` | Logical account or worker ID attached to `ProgressEvent`s |
| `logger` | `Logger \| undefined` | `NOOP_LOGGER` | Structured logger receiving sanitized status events |
| `onProgress` | `ProgressCallback \| undefined` | `undefined` | Progress event callback |
| `searchProfile` | `SearchProfileOverride \| undefined` | `DEFAULT_SEARCH_PROFILE` | Overrides for search URL and DOM selectors |
| `authProfile` | `AuthProfileOverride \| undefined` | `DEFAULT_AUTH_PROFILE` | Overrides for login screen selectors and endpoints |
| `interaction` | `InteractionConfig \| undefined` | Defaults | Timing/motion bounds for pointer, typing, and scroll |
| `navigationTimeoutMs` | `number \| undefined` | `10000` | Default `goto` / load timeout in ms |
| `uiUpdateDelayMs` | `number \| undefined` | `500` | Settle delay after UI actions in ms |
| `loginTimeoutMs` | `number \| undefined` | `120000` | Overall login deadline in ms |
| `maxAuthRetries` | `number \| undefined` | `5` | Maximum retries per step / missing step |
| `totpProvider` | `TotpProvider \| undefined` | Built-in RFC 6238 | Optional custom async/sync 2FA code provider |

---

## Services

### `SearchService` (`client.search`)

| Method | Return Type | Notes |
| --- | --- | --- |
| `buildSearchUrl(options)` | `string` | Encodes `q`, `gl`, `hl` onto `searchProfile.baseUrl` |
| `gotoGoogle(options?)` | `Promise<void>` | Navigates to homepage with optional `gl` and `hl` |
| `isCaptchaDetected(signal?)` | `Promise<boolean>` | Checks `/sorry` URL markers and `captchaSelectors` |
| `collectResults(options)` | `Promise<SearchResult[]>` | 1-based pages, sponsored filtering, deduplication; throws `SerpKitError('CAPTCHA_REQUIRED')` immediately on gate |
| `searchAndVisit(options)` | `Promise<SearchVisitResult>` | Searches across `repeat` and `maxPages`, enforces domain boundaries, returns `status: 'captcha_required'` on gate |
| `findTargetInResults(targetUrl, signal?)` | `Promise<boolean>` | Checks links with `matchesTargetUrl` |
| `clickTargetResult(targetUrl, signal?)` | `Promise<boolean>` | Clicks matched link with escaped CSS attribute selector |
| `hoverTargetResult(targetUrl, durationMs?, signal?)` | `Promise<boolean>` | Scrolls to and hovers matched target anchor |
| `hoverResults(options)` | `Promise<number>` | Hovers up to `numResults` SERP headings |
| `goToNextPage(signal?)` | `Promise<boolean>` | Clicks configured `nextPageButton` |
| `goToPreviousPage(signal?)` | `Promise<boolean>` | Clicks configured `previousPageButton` |

### `PageService` (`client.page`)

| Method | Return Type | Notes |
| --- | --- | --- |
| `visitUrl(options)` | `Promise<void>` | Validates `http:`/`https:` URL, resolves preset referrers (`google`, `bing`, `duckduckgo`), scrolls, paces via `delay` |
| `scrollPage(options?)` | `Promise<void>` | Delegates to `InteractionService.scroll` |
| `scrollWithType(options)` | `Promise<void>` | Supports `'random'`, `'smooth'`, `'reading'`, `'up_down'` |
| `scrollToTop(signal?)` | `Promise<void>` | Scrolls to `(0, 0)` |
| `scrollToBottom(signal?)` | `Promise<void>` | Scrolls to `document.body.scrollHeight` |
| `moveMouseRandom(signal?)` | `Promise<{ x: number; y: number } \| null>` | Moves pointer smoothly inside viewport bounds |

### `AuthService` (`client.auth`)

| Method | Return Type | Notes |
| --- | --- | --- |
| `isLoggedIn(signal?)` | `Promise<boolean>` | Checks `authProfile.loggedInIndicators` |
| `login(credentials, options?)` | `Promise<LoginResult>` | Deterministic priority FSM; returns fresh `LoginResult` every call |

`LoginStatus` values:
`'authenticated' | 'already_authenticated' | 'captcha_required' | 'invalid_credentials' | 'auth_error' | 'two_factor_required' | 'recovery_email_required' | 'phone_verification_required' | 'timeout' | 'aborted' | 'failed'`.

### `InteractionService` (`client.interaction`)

| Method | Return Type | Notes |
| --- | --- | --- |
| `findVisibleSelector(selectors, options?)` | `Promise<string \| null>` | CSS/XPath routing with optional retries |
| `exists(selectors, options?)` | `Promise<boolean>` | Visibility check across CSS/XPath selectors |
| `click(selectors, options?)` | `Promise<boolean>` | Native click, force click, pointer click, and DOM click fallbacks |
| `fill(selectors, value, options?)` | `Promise<boolean>` | Focuses, clears, and types (`secret: true` disables typos and logging) |
| `type(text, options?)` | `Promise<void>` | Keystroke pacing with `AbortSignal` support |
| `moveMouse(x, y, options?)` | `Promise<void>` | Cubic Bezier path from internal `#pointer` state |
| `moveToElement(selector, options?)` | `Promise<boolean>` | Moves pointer to element center |
| `scroll(options?)` | `Promise<void>` | Mouse wheel scrolling with `window.scrollBy` DOM fallback |
| `scrollToElement(selector, signal?)` | `Promise<boolean>` | Scrolls element into view |
| `getText(selectors)` | `Promise<string \| null>` | Extracts trimmed element text |
| `getScrollSpeedMs(speed?)` | `number` | Resolves `'slow' \| 'medium' \| 'fast'` scroll pause delay in ms |

---

## Pure Utilities & Errors (`serpkit`)

- **TOTP:** `decodeBase32(secretBase32)`, `generateTotp(secretBase32, options?)` (RFC 6238 SHA-1/256/512 using `BigInt` 8-byte counter), `resolveTotpCode(secret, provider?, options?)`.
- **Intervals:** `normalizeInterval(range)`, `randomInterval(range)`, `randomInt(min, max)`, `randomFloat(min, max)`, `sleepAbortable(ms, signal?)`, `waitInterval(range, signal?)`, `throwIfAborted(signal?)`.
- **URLs & Selectors:** `validateHttpUrl(rawUrl)`, `buildSearchUrl(options)`, `normalizeResultUrl(rawUrl, baseUrl?)`, `matchesTargetUrl(candidateUrl, targetPattern)`, `isCaptchaUrl(rawUrl, markers?)`, `escapeCssAttrValue(value)`, `isXPathSelector(selector)`.
- **Errors:** `SerpKitError` (`SerpKitErrorCode`), `isSerpKitError(error)`.

---

## `serpkit/playwright` & `serpkit/params`

- `createPlaywrightDriver(page: Page): PageDriver` (`serpkit/playwright`)
- `GOOGLE_COUNTRIES: readonly CountryParam[]` (`243` entries, `serpkit/params`)
- `GOOGLE_LANGUAGES: readonly LanguageParam[]` (`154` entries, `serpkit/params`)
- `findCountryByCode(code)`, `findLanguageByCode(code)`, `isValidCountryCode(code)`, `isValidLanguageCode(code)`
