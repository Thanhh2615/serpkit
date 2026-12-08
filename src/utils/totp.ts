import { createHmac } from 'node:crypto'
import type { TotpAlgorithm, TotpOptions, TotpProvider } from '../contracts/types.js'
import { SerpKitError } from '../errors.js'

const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'
const SUPPORTED_TOTP_ALGORITHMS: ReadonlySet<string> = new Set(['sha1', 'sha256', 'sha512'])
const BASE32_LOOKUP: ReadonlyMap<string, number> = new Map(
  Array.from(BASE32_ALPHABET, (char, index) => [char, index] as const),
)

/** Decodes an RFC 4648 Base32 secret (ignoring spaces/hyphens and trailing `=` padding) into bytes. */
export function decodeBase32(secretBase32: string): Buffer {
  const compacted = secretBase32.replace(/[\s-]+/g, '').toUpperCase()
  if (compacted.length === 0) {
    throw new SerpKitError({
      code: 'TOTP_ERROR',
      message: 'TOTP secret must not be empty',
    })
  }

  const firstPad = compacted.indexOf('=')
  const body = firstPad === -1 ? compacted : compacted.slice(0, firstPad)
  if (firstPad !== -1 && compacted.slice(firstPad).replace(/=/g, '').length > 0) {
    throw new SerpKitError({
      code: 'TOTP_ERROR',
      message: 'Invalid Base32 padding inside TOTP secret',
    })
  }

  if (body.length === 0) {
    throw new SerpKitError({
      code: 'TOTP_ERROR',
      message: 'TOTP secret must not be empty',
    })
  }

  let bits = 0
  let value = 0
  const bytes: number[] = []

  for (const char of body) {
    const code = BASE32_LOOKUP.get(char)
    if (code === undefined) {
      throw new SerpKitError({
        code: 'TOTP_ERROR',
        message: 'Invalid Base32 character in TOTP secret',
      })
    }
    value = ((value << 5) | code) & 0xfff
    bits += 5
    if (bits >= 8) {
      bits -= 8
      bytes.push((value >>> bits) & 0xff)
    }
  }

  if (bytes.length === 0) {
    throw new SerpKitError({
      code: 'TOTP_ERROR',
      message: 'TOTP secret must contain at least one full byte',
    })
  }

  return Buffer.from(bytes)
}

function validateTotpOptions(options?: TotpOptions): {
  readonly counter: bigint
  readonly digits: number
  readonly algorithm: TotpAlgorithm
} {
  const timestampMs = options?.timestampMs ?? Date.now()
  const periodSeconds = options?.periodSeconds ?? 30
  const digits = options?.digits ?? 6
  const algorithm = options?.algorithm ?? 'sha1'

  if (!SUPPORTED_TOTP_ALGORITHMS.has(algorithm)) {
    throw new SerpKitError({
      code: 'TOTP_ERROR',
      message: `Unsupported TOTP algorithm: ${String(algorithm)}`,
    })
  }

  if (!Number.isFinite(timestampMs) || timestampMs < 0) {
    throw new SerpKitError({
      code: 'TOTP_ERROR',
      message: 'TOTP timestampMs must be a non-negative finite number',
    })
  }
  if (!Number.isFinite(periodSeconds) || periodSeconds <= 0) {
    throw new SerpKitError({
      code: 'TOTP_ERROR',
      message: 'TOTP periodSeconds must be a positive finite number',
    })
  }
  if (!Number.isInteger(digits) || digits < 1 || digits > 9) {
    throw new SerpKitError({
      code: 'TOTP_ERROR',
      message: 'TOTP digits must be an integer between 1 and 9',
    })
  }

  const steps = Math.floor(timestampMs / 1000 / periodSeconds)
  if (!Number.isFinite(steps) || steps < 0) {
    throw new SerpKitError({
      code: 'TOTP_ERROR',
      message: 'TOTP counter must be a non-negative finite integer',
    })
  }

  return {
    counter: BigInt(steps),
    digits,
    algorithm,
  }
}

function extractDynamicBinaryCode(digest: Buffer): number {
  const lastByte = digest.at(-1)
  if (lastByte === undefined) {
    throw new SerpKitError({
      code: 'TOTP_ERROR',
      message: 'HMAC digest is empty',
    })
  }

  const offset = lastByte & 0x0f
  const b0 = digest[offset]
  const b1 = digest[offset + 1]
  const b2 = digest[offset + 2]
  const b3 = digest[offset + 3]

  if (b0 === undefined || b1 === undefined || b2 === undefined || b3 === undefined) {
    throw new SerpKitError({
      code: 'TOTP_ERROR',
      message: 'HMAC digest is shorter than expected for dynamic truncation',
    })
  }

  return ((b0 & 0x7f) << 24) | ((b1 & 0xff) << 16) | ((b2 & 0xff) << 8) | (b3 & 0xff)
}

/** Generates a zero-padded RFC 6238 TOTP code using an 8-byte BigInt counter. */
export function generateTotp(secretBase32: string, options?: TotpOptions): string {
  const secret = decodeBase32(secretBase32)
  const { counter, digits, algorithm } = validateTotpOptions(options)

  const counterBuffer = Buffer.alloc(8)
  counterBuffer.writeBigUInt64BE(counter, 0)

  const digest = createHmac(algorithm, secret).update(counterBuffer).digest()
  const binaryCode = extractDynamicBinaryCode(digest)
  const otp = binaryCode % 10 ** digits
  return String(otp).padStart(digits, '0')
}

/** Resolves a TOTP code via an optional external `TotpProvider` or falls back to `generateTotp`. */
export async function resolveTotpCode(
  secret: string,
  provider?: TotpProvider,
  options?: TotpOptions,
): Promise<string> {
  if (provider !== undefined) {
    const provided = (await provider(secret)).trim()
    if (provided.length === 0) {
      throw new SerpKitError({
        code: 'TOTP_ERROR',
        message: 'Custom totpProvider returned an empty verification code',
      })
    }
    return provided
  }
  return generateTotp(secret, options)
}
