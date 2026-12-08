import { existsSync } from 'node:fs'
import { readdir, readFile, stat } from 'node:fs/promises'
import { dirname, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const PACKAGE_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..')
const TARGET_SOURCE_LINES = 500
const MAX_SOURCE_LINES = 550

const OBFUSCATION_PATTERN = /\batob\s*\(/
const LATIN_DIACRITIC_RE = /[\u00C0-\u024F\u1E00-\u1EFF]/
const PRIVATE_IPV4_RE =
  /\b(?:192\.168\.\d{1,3}\.\d{1,3}|10\.\d{1,3}\.\d{1,3}\.\d{1,3}|172\.(?:1[6-9]|2\d|3[01])\.\d{1,3}\.\d{1,3})\b/
const EMBEDDED_IMAGE_RE = /<svg|<img|!\[[^\]]*\]\(/i
const RELATIVE_MD_LINK_RE = /\[[^\]]+\]\((?!https?:|mailto:|#)([^)#]+)(?:#[^)]+)?\)/g
const DIST_SIZE_ROW_RE = /`(dist\/[^`]+)`\s*\(`(\d+\.\d{2})\s*KB`\)/g
const LEGACY_LEFTOVER_RE =
  /clickDecoyResults|service=youtube|tp-yt-paper-button|ytcp-button|#avatar-btn|youtube\.com/i
const ROOT_DOC_FILES = ['README.md', 'CHANGELOG.md', 'CONTRIBUTING.md', 'SECURITY.md']

async function walkFiles(dirPath: string): Promise<string[]> {
  if (!existsSync(dirPath)) {
    return []
  }
  const entries = await readdir(dirPath, { withFileTypes: true })
  const files: string[] = []
  for (const entry of entries) {
    const fullPath = join(dirPath, entry.name)
    if (entry.isDirectory()) {
      files.push(...(await walkFiles(fullPath)))
    } else if (entry.isFile()) {
      files.push(fullPath)
    }
  }
  return files.sort()
}

function toPosixRelative(filePath: string): string {
  return relative(PACKAGE_ROOT, filePath).replace(/\\/g, '/')
}

function findLineMatches(content: string, pattern: RegExp, relPath: string): string[] {
  const hits: string[] = []
  const lines = content.split(/\r?\n/)
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index] ?? ''
    const match = pattern.exec(line)
    if (match !== null) {
      hits.push(`${relPath}:${index + 1} (${match[0]})`)
    }
  }
  return hits
}

async function collectDocFiles(): Promise<string[]> {
  const docsDirFiles = await walkFiles(join(PACKAGE_ROOT, 'docs'))
  const rootDocs = ROOT_DOC_FILES.map((name) => join(PACKAGE_ROOT, name)).filter((filePath) =>
    existsSync(filePath),
  )
  return [...docsDirFiles, ...rootDocs]
}

describe('package hygiene and build isolation invariants', () => {
  it(`enforces ~${TARGET_SOURCE_LINES} LOC soft target (${MAX_SOURCE_LINES} ceiling) and zero obfuscation`, async () => {
    const srcTsFiles = (await walkFiles(join(PACKAGE_ROOT, 'src'))).filter((filePath) =>
      filePath.endsWith('.ts'),
    )
    const testTsFiles = (await walkFiles(join(PACKAGE_ROOT, 'test'))).filter((filePath) =>
      filePath.endsWith('.ts'),
    )
    expect(srcTsFiles.length).toBeGreaterThan(0)

    const locViolations: string[] = []
    const obfuscationViolations: string[] = []
    const legacyHits: string[] = []

    for (const filePath of srcTsFiles) {
      const relPath = toPosixRelative(filePath)
      const content = await readFile(filePath, 'utf8')
      const lineCount = content.split(/\r?\n/).length
      if (lineCount > MAX_SOURCE_LINES) {
        locViolations.push(`${relPath} (${lineCount} lines > ${MAX_SOURCE_LINES})`)
      }
      legacyHits.push(...findLineMatches(content, LEGACY_LEFTOVER_RE, relPath))
    }

    for (const filePath of [...srcTsFiles, ...testTsFiles]) {
      const relPath = toPosixRelative(filePath)
      const content = await readFile(filePath, 'utf8')
      obfuscationViolations.push(...findLineMatches(content, OBFUSCATION_PATTERN, relPath))
    }

    expect(locViolations).toEqual([])
    expect(obfuscationViolations).toEqual([])
    expect(legacyHits).toEqual([])
  })

  it('contains zero Latin diacritics and zero private IPv4 literals across source, tests, docs, and params JSON', async () => {
    const srcFiles = await walkFiles(join(PACKAGE_ROOT, 'src'))
    const testFiles = await walkFiles(join(PACKAGE_ROOT, 'test'))
    const docFiles = await collectDocFiles()
    const textTargets = [...srcFiles, ...testFiles, ...docFiles].filter((filePath) =>
      /\.(?:ts|json|md)$/.test(filePath),
    )
    const ipTargets = [...textTargets, join(PACKAGE_ROOT, 'package.json')].filter((filePath) =>
      existsSync(filePath),
    )

    const diacriticHits: string[] = []
    for (const filePath of textTargets) {
      const content = await readFile(filePath, 'utf8')
      diacriticHits.push(...findLineMatches(content, LATIN_DIACRITIC_RE, toPosixRelative(filePath)))
    }

    const privateIpHits: string[] = []
    for (const filePath of ipTargets) {
      const content = await readFile(filePath, 'utf8')
      privateIpHits.push(...findLineMatches(content, PRIVATE_IPV4_RE, toPosixRelative(filePath)))
    }

    expect(diacriticHits).toEqual([])
    expect(privateIpHits).toEqual([])
  })

  it('keeps markdown documentation free of embedded images and broken relative links', async () => {
    const docFiles = (await collectDocFiles()).filter((filePath) => filePath.endsWith('.md'))
    expect(docFiles.length).toBeGreaterThanOrEqual(8)

    const imageHits: string[] = []
    const brokenLinks: string[] = []

    for (const filePath of docFiles) {
      const content = await readFile(filePath, 'utf8')
      if (EMBEDDED_IMAGE_RE.test(content)) {
        imageHits.push(toPosixRelative(filePath))
      }

      RELATIVE_MD_LINK_RE.lastIndex = 0
      let match: RegExpExecArray | null
      while ((match = RELATIVE_MD_LINK_RE.exec(content)) !== null) {
        const relTarget = match[1]
        if (relTarget === undefined || relTarget.length === 0) {
          continue
        }
        if (!existsSync(resolve(dirname(filePath), relTarget))) {
          brokenLinks.push(`${toPosixRelative(filePath)} -> ${relTarget}`)
        }
      }
    }

    expect(imageHits).toEqual([])
    expect(brokenLinks).toEqual([])
  })

  it('enforces zero runtime dependencies and optional playwright-core peer isolation', async () => {
    const pkgRaw: unknown = JSON.parse(await readFile(join(PACKAGE_ROOT, 'package.json'), 'utf8'))
    expect(typeof pkgRaw).toBe('object')
    expect(pkgRaw).not.toBeNull()
    const pkg = pkgRaw as Record<string, unknown>
    expect(pkg['dependencies']).toEqual({})

    const srcFiles = (await walkFiles(join(PACKAGE_ROOT, 'src'))).filter((filePath) =>
      filePath.endsWith('.ts'),
    )
    const srcLeaks: string[] = []
    for (const filePath of srcFiles) {
      const rel = toPosixRelative(filePath)
      if (rel === 'src/playwright/index.ts') {
        continue
      }
      if ((await readFile(filePath, 'utf8')).includes('playwright-core')) {
        srcLeaks.push(rel)
      }
    }
    expect(srcLeaks).toEqual([])
  })

  it('isolates playwright-core to dist/playwright/, emits zero .map files, and matches README sizes when built', async () => {
    const distDir = join(PACKAGE_ROOT, 'dist')
    expect(existsSync(distDir), 'dist/ is missing; run pnpm run build before pnpm test').toBe(true)

    const distFiles = await walkFiles(distDir)
    expect(distFiles).toHaveLength(12)
    const mapFiles: string[] = []
    const leakedPlaywright: string[] = []

    for (const filePath of distFiles) {
      const rel = toPosixRelative(filePath)
      if (rel.endsWith('.map')) {
        mapFiles.push(rel)
      }
      if (rel.startsWith('dist/playwright/')) {
        continue
      }
      if (!/\.(?:js|cjs|d\.ts|d\.cts)$/.test(rel)) {
        continue
      }
      if ((await readFile(filePath, 'utf8')).includes('playwright-core')) {
        leakedPlaywright.push(rel)
      }
    }

    expect(mapFiles).toEqual([])
    expect(leakedPlaywright).toEqual([])

    const readme = await readFile(join(PACKAGE_ROOT, 'README.md'), 'utf8')
    const mismatches: string[] = []
    let checked = 0
    DIST_SIZE_ROW_RE.lastIndex = 0
    let match: RegExpExecArray | null
    while ((match = DIST_SIZE_ROW_RE.exec(readme)) !== null) {
      const relFile = match[1]
      const listedKb = match[2]
      if (relFile === undefined || listedKb === undefined) {
        continue
      }
      checked += 1
      const info = await stat(join(PACKAGE_ROOT, relFile))
      const actualKb = (info.size / 1024).toFixed(2)
      if (actualKb !== listedKb) {
        mismatches.push(`${relFile}: README=${listedKb} KB actual=${actualKb} KB`)
      }
    }

    expect(checked).toBe(12)
    expect(mismatches).toEqual([])
  })
})
