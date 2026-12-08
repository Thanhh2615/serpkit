# Security Policy

## Supported Versions

Security fixes are maintained for the active release branch:

| Version | Supported |
| --- | --- |
| `0.1.x` | Yes |
| `< 0.1.0` | No |

## Reporting a Vulnerability

Please **do not** report security vulnerabilities through public GitHub issues.

Use GitHub Security Advisories on the repository:

`https://github.com/Thanhh2615/serpkit/security/advisories/new`

Include:

- A clear description of the vulnerability and potential impact.
- Minimal offline reproduction steps or proof-of-concept.
- Affected subpath (`serpkit`, `serpkit/playwright`, or `serpkit/params`) and Node.js version.

## Security Design Practices

- **Private field encapsulation:** `SerpKit` and all internal service classes store fields in ES `#private` slots (`Object.keys(client)` returns `[]`, `JSON.stringify(client)` returns `'{}'`).
- **No secret logging or password-type toggling:** `AuthService` and `InteractionService` never log plaintext `password`, `totpSecret`, `recoveryEmail`, or generated TOTP codes, disable typo simulation on secret fields, and never mutate `input[type="password"]`.
- **Safe URL and CSS selector handling:** `validateHttpUrl` accepts only `http:` and `https:` URLs, `matchesTargetUrl` enforces true domain boundaries (blocking lookalike host matches), and `escapeCssAttrValue` escapes special characters before CSS selector interpolation.
- **No CAPTCHA bypass:** Encountering `reCAPTCHA` or `/sorry` fails fast immediately without solver polling or automated circumvention.
- **Optional dependency isolation:** `playwright-core` is an optional peer dependency confined solely to `serpkit/playwright`; root `serpkit` carries zero runtime dependencies.
