import { describe, expect, it, vi } from 'vitest'
import type { TotpAlgorithm } from '../../src/contracts/index.js'
import { isSerpKitError } from '../../src/errors.js'
import { decodeBase32, generateTotp, resolveTotpCode } from '../../src/utils/totp.js'

const RFC6238_SHA1_SECRET = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ'
const RFC6238_SHA256_SECRET =
  'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQGEZA===='
const RFC6238_SHA512_SECRET =
  'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQGEZDGNA='

describe('RFC 6238 TOTP generation and Base32 decoding', () => {
  it.each([
    { seconds: 59, sha1: '94287082', sha256: '46119246', sha512: '90693936' },
    { seconds: 1111111109, sha1: '07081804', sha256: '68084774', sha512: '25091201' },
    { seconds: 1111111111, sha1: '14050471', sha256: '67062674', sha512: '99943326' },
    { seconds: 1234567890, sha1: '89005924', sha256: '91819424', sha512: '93441116' },
    { seconds: 2000000000, sha1: '69279037', sha256: '90698825', sha512: '38618901' },
    { seconds: 20000000000, sha1: '65353130', sha256: '77737706', sha512: '47863826' },
  ])(
    'matches RFC 6238 Appendix B vectors at t=$seconds (including BigInt > 32-bit counter)',
    ({ seconds, sha1, sha256, sha512 }) => {
      const timestampMs = seconds * 1000
      expect(
        generateTotp(RFC6238_SHA1_SECRET, { timestampMs, digits: 8, algorithm: 'sha1' }),
      ).toBe(sha1)
      expect(
        generateTotp(RFC6238_SHA256_SECRET, { timestampMs, digits: 8, algorithm: 'sha256' }),
      ).toBe(sha256)
      expect(
        generateTotp(RFC6238_SHA512_SECRET, { timestampMs, digits: 8, algorithm: 'sha512' }),
      ).toBe(sha512)
    },
  )

  it('defaults to 6-digit SHA-1 and normalizes Base32 whitespace, hyphens, lowercase, and padding', () => {
    const clean = generateTotp(RFC6238_SHA1_SECRET, { timestampMs: 59_000 })
    const formatted = generateTotp('gezd-gnbv gy3t qojq gezd gnbv gy3t qojq====', {
      timestampMs: 59_000,
    })
    expect(clean).toBe('287082')
    expect(formatted).toBe(clean)
    expect(decodeBase32('MZXW6YTBOI======').toString('ascii')).toBe('foobar')
    expect(decodeBase32('mzxw6ytb').toString('ascii')).toBe('fooba')
  })

  it('rejects invalid Base32 inputs and out-of-range TOTP parameters with SerpKitError(TOTP_ERROR)', () => {
    for (const badSecret of ['', '   ', '====', 'ABC=DEF=', 'INVALID189']) {
      expect(() => decodeBase32(badSecret)).toThrow()
      try {
        decodeBase32(badSecret)
      } catch (err) {
        expect(isSerpKitError(err)).toBe(true)
        if (isSerpKitError(err)) {
          expect(err.code).toBe('TOTP_ERROR')
        }
      }
    }

    expect(() => generateTotp(RFC6238_SHA1_SECRET, { digits: 0 })).toThrow()
    expect(() => generateTotp(RFC6238_SHA1_SECRET, { digits: 10 })).toThrow()
    expect(() => generateTotp(RFC6238_SHA1_SECRET, { periodSeconds: 0 })).toThrow()
    expect(() => generateTotp(RFC6238_SHA1_SECRET, { timestampMs: -1 })).toThrow()
    try {
      generateTotp(RFC6238_SHA1_SECRET, { algorithm: 'md5' as unknown as TotpAlgorithm })
      expect.unreachable('Expected invalid TOTP algorithm to throw')
    } catch (err) {
      expect(isSerpKitError(err)).toBe(true)
      if (isSerpKitError(err)) {
        expect(err.code).toBe('TOTP_ERROR')
      }
    }
  })

  it('supports custom totpProvider hook and validates returned codes', async () => {
    const provider = vi.fn().mockResolvedValue(' 654321 ')
    const code = await resolveTotpCode(RFC6238_SHA1_SECRET, provider)
    expect(code).toBe('654321')
    expect(provider).toHaveBeenCalledWith(RFC6238_SHA1_SECRET)

    await expect(resolveTotpCode(RFC6238_SHA1_SECRET, async () => '   ')).rejects.toThrow()
    const fallback = await resolveTotpCode(RFC6238_SHA1_SECRET, undefined, { timestampMs: 59_000 })
    expect(fallback).toBe('287082')
  })
})
