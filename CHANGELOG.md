# Changelog

All notable changes to `serpkit` are documented in this file.

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/).

## [0.1.1] - 2026-12-08

### Fixed
- Allow explicit `undefined` optional fields under `exactOptionalPropertyTypes` in `SearchProfileOverride`, `AuthProfileOverride`, and `SerpKitError.details`.
- Reject already-aborted `AbortSignal` asynchronously in `sleepAbortable()` instead of throwing synchronously.
- Validate `generateTotp()` digest algorithm (`sha1`, `sha256`, `sha512`) and throw `SerpKitError` (`TOTP_ERROR`) on unsupported algorithms.
- Clamp `InteractionService.type()` typo character codes strictly to printable ASCII (`0x21`-`0x7e`).
- Validate and normalize `profile.baseUrl` in `SearchService.gotoGoogle()` and `profile.accountUrl` in `AuthService` (`#handleHomeAddressSkip` fallback) via `validateHttpUrl()` before navigation.

### Documentation
- Document `getScrollSpeedMs(speed?)` in `docs/api-reference.md` and refresh `dist/` output sizes in `README.md`.

### Tests
- Enforce built `dist/` presence (12 files, zero `.map`) in `test/core/package-hygiene.test.ts` and add regression coverage for Playwright delegation, `use2fa` chooser, `emailTryAgainButton`, and `recoveryEmail` log redaction.

## [0.1.0] - 2026-12-08

### Added

- Standalone `SerpKit` client facade (`createSerpKit`) with lazy ES `#private` service getters (`search`, `page`, `auth`, `interaction`) preserving instances across `setTargetId()` updates.
- Playwright-free `PageDriver` contract in root `serpkit` with isolated `createPlaywrightDriver(page)` adapter under `serpkit/playwright`.
- Static Google `gl` (`243` countries) and `hl` (`154` languages) parameter tables and lookup helpers under `serpkit/params`.
- `SearchService` with sponsored-container exclusion, 1-based pagination, deduplicated result extraction, preserved `maxPages` across `repeat`, domain-boundary target matching, safe CSS escaping, and fail-fast `CAPTCHA_REQUIRED` / `captcha_required` handling.
- `PageService` and `InteractionService` with internal `#pointer` cubic Bezier movement, CSS/XPath DOM script routing, keystroke pacing, abortable intervals (`AbortSignal` timer and listener cleanup), and corrected `reading` scroll behavior.
- `AuthService` deterministic priority state machine with immediate `captcha_required` termination, Next-click failure detection, credential validation, and built-in RFC 6238 SHA-1/256/512 TOTP (`BigInt` 8-byte counter) plus `totpProvider` hook.
- Comprehensive offline test suite, strict `package-hygiene.test.ts` checks, dual ESM/CJS `tsup` build, and documentation.
