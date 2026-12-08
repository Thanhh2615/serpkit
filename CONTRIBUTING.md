# Contributing to serpkit

Thank you for helping improve `serpkit`.

## Development Setup

Requirements:

- Node.js `>= 20`
- `pnpm` (`packageManager` is pinned to `pnpm@12.18.0`)

Install dependencies:

```bash
pnpm install
```

## Verification Commands

Run all quality gates in order (build before test so `package-hygiene.test.ts` inspects fresh `dist/` artifacts):

```bash
pnpm run typecheck
pnpm run lint
pnpm run build
pnpm test
```

## Coding Standards

1. **Strict TypeScript:** `tsconfig.json` compiles `src/**/*` with `lib: ["ES2022"]` (no `"DOM"`), `strict`, `exactOptionalPropertyTypes`, `noUncheckedIndexedAccess`, `noImplicitOverride`, and zero type suppressions.
2. **ESLint rules:** Zero `@typescript-eslint/no-explicit-any`, zero non-null assertions (`!`), separate `import type` statements (`consistent-type-imports`), `max-depth: 4`, `eqeqeq: ['error', 'always']`, and zero `console.*` calls (`no-console`).
3. **Cohesive module size:** Keep every `src/**/*.ts` file near the `~500` LOC soft guideline and strictly `<= 550` LOC (enforced by [package-hygiene.test.ts](./test/core/package-hygiene.test.ts)).
4. **Encapsulation & secrets:** Store driver references, configuration, and pointer state in ES `#private` fields so `JSON.stringify(instance)` returns `'{}'`. Never log passwords, TOTP secrets, recovery emails, or generated OTP codes.
5. **Playwright isolation:** Keep `playwright-core` strictly inside `src/playwright/index.ts`. Root `serpkit` and `serpkit/params` must remain free of `playwright-core` imports and DOM library dependencies.
6. **No CAPTCHA bypass:** Never implement automated CAPTCHA solving, solver extension polling, or wait-out loops; fail fast with `captcha_required` or `CAPTCHA_REQUIRED`.
7. **Offline unit tests:** Default `pnpm test` runs offline under Vitest without hitting live Google servers.
8. **Commits:** Follow [Conventional Commits](https://www.conventionalcommits.org/).

## Licensing

Contributions to `serpkit` are licensed under [AGPL-3.0-only](./LICENSE).
