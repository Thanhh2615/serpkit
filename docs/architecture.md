# Architecture

`serpkit` is designed around narrow contracts, zero runtime dependencies, and strict separation between automation orchestration and browser engine bindings.

## Core Design Principles

### 1. Playwright-Free `PageDriver` Seam

All core services (`SearchService`, `PageService`, `AuthService`, `InteractionService`) depend exclusively on the `PageDriver` interface defined in [src/contracts/driver.ts](../src/contracts/driver.ts).

- Root `serpkit` compiles with `"lib": ["ES2022"]` (without `"DOM"`), ensuring generated `.d.ts` and `.d.cts` declarations stay Node-pure and pass strict `skipLibCheck: false` checks even when `playwright-core` is not installed.
- `serpkit/playwright` isolates the optional `playwright-core` adapter in [src/playwright/index.ts](../src/playwright/index.ts).
- Callers can inject Playwright, Electron `WebContents`, raw CDP wrappers, or lightweight offline test fakes (`MockPageDriver`) through the exact same interface.

### 2. ES `#private` State & Lazy Service Preservation

`SerpKit` and every service class hold dependencies, configuration, logger hooks, and pointer coordinates (`#pointer`) inside ES `#private` fields:

- `Object.keys(client)` returns `[]` and `JSON.stringify(client)` returns `'{}'`.
- `client.setTargetId(id)` updates `#targetId` dynamically without reinstantiating lazy service getters (`search`, `page`, `auth`, `interaction`); services read the active target ID through a closure callback when emitting `ProgressEvent`s.

### 3. Deterministic Auth FSM & Zero CAPTCHA Bypass

`AuthService` detects UI screens using a fixed priority list (`AUTH_STEP_PRIORITY` in [src/services/auth-steps.ts](../src/services/auth-steps.ts)):

1. `verificationScreen` (highest priority) — fails fast immediately with `status: 'captcha_required'` and zero solver/extension polling.
2. `loggedInIndicators` — terminates immediately with `status: 'authenticated'`.
3. Credential, 2FA, recovery, and post-login nudge steps — processed once per transition with explicit Next-click failure detection and error-banner checks (`emailError`, `passwordError`).

Two-factor codes are generated locally via RFC 6238 HMAC (`node:crypto`) using an 8-byte `BigInt` counter (`writeBigUInt64BE`), or delegated to an injected `totpProvider` hook. Plaintext passwords, TOTP secrets, recovery emails, and OTP codes are never emitted to `Logger` or `ProgressCallback`.

### 4. URL, Selector & Timer Safety

- `validateHttpUrl` enforces `http:` / `https:` schemes.
- `matchesTargetUrl` unwraps Google `/url?q=` redirects and compares normalized host boundaries so lookalike domains (for example, `evil-example.com` for `example.com`) do not match `example.com`.
- `isCaptchaUrl` inspects hostname and path segments without matching query terms such as `?q=recaptcha`.
- `sleepAbortable` attaches `{ once: true }` listeners and explicitly clears both timers and event listeners upon completion or abort.

## Directory Layout

```text
src/
  client.ts               # SerpKit facade & createSerpKit factory
  errors.ts               # SerpKitError taxonomy
  index.ts                # Explicit named root exports
  contracts/              # PageDriver, Logger, Options, and Domain Types
  params/                 # countries.json (243), languages.json (154), lookups
  playwright/             # Isolated playwright-core adapter (createPlaywrightDriver)
  profiles/               # Configurable SearchProfile & AuthProfile defaults
  services/               # Interaction, Page, Search, Auth & modular helpers
  utils/                  # Interval coercion/sleep, URL validation/matching, RFC 6238 TOTP
```
