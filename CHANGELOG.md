# Changelog

All notable changes to `serpkit` are documented in this file.

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/).

## [0.1.0] - 2026-12-08

### Added

- Standalone `SerpKit` client facade (`createSerpKit`) with lazy ES `#private` service getters (`search`, `page`, `auth`, `interaction`) preserving instances across `setTargetId()` updates.
- Playwright-free `PageDriver` contract in root `serpkit` with isolated `createPlaywrightDriver(page)` adapter under `serpkit/playwright`.
- Static Google `gl` (`243` countries) and `hl` (`154` languages) parameter tables and lookup helpers under `serpkit/params`.
- `SearchService` with sponsored-container exclusion, 1-based pagination, deduplicated result extraction, preserved `maxPages` across `repeat`, domain-boundary target matching, safe CSS escaping, and fail-fast `CAPTCHA_REQUIRED` / `captcha_required` handling.
- `PageService` and `InteractionService` with internal `#pointer` cubic Bezier movement, CSS/XPath DOM script routing, keystroke pacing, abortable intervals (`AbortSignal` timer and listener cleanup), and corrected `reading` scroll behavior.
- `AuthService` deterministic priority state machine with immediate `captcha_required` termination, Next-click failure detection, credential validation, and built-in RFC 6238 SHA-1/256/512 TOTP (`BigInt` 8-byte counter) plus `totpProvider` hook.
- Comprehensive offline test suite, strict `package-hygiene.test.ts` checks, dual ESM/CJS `tsup` build, and documentation.
