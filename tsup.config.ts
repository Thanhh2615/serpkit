import { rmSync } from 'node:fs'
import { defineConfig } from 'tsup'
import type { Options } from 'tsup'

function createSubpathConfig(entry: Record<string, string>): Options {
  return {
    entry,
    format: ['esm', 'cjs'],
    dts: true,
    clean: false,
    sourcemap: false,
    splitting: false,
    treeshake: true,
    target: 'node20',
    external: ['playwright-core'],
    outExtension({ format }) {
      return {
        js: format === 'esm' ? '.js' : '.cjs',
      }
    },
  }
}

export default defineConfig(() => {
  rmSync('dist', { recursive: true, force: true })
  return [
    createSubpathConfig({ index: 'src/index.ts' }),
    createSubpathConfig({ 'playwright/index': 'src/playwright/index.ts' }),
    createSubpathConfig({ 'params/index': 'src/params/index.ts' }),
  ]
})
