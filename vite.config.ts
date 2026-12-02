import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { defineConfig } from 'vitest/config'
import type { Plugin } from 'vite'
import react from '@vitejs/plugin-react'

/**
 * Writes dist/sw.js from scripts/sw-template.js: the list of files that make up the app,
 * a build name that changes when any of them changes, and the data version.
 */
function serviceWorker(): Plugin {
  return {
    name: 'qwt-service-worker',
    apply: 'build',
    generateBundle(_options, bundle) {
      const built = Object.keys(bundle).filter((f) => f !== 'index.html').sort()
      // "./" is the page itself; the rest of the list are the files in public/ that the page needs
      const shell = ['./', ...built, 'manifest.webmanifest', 'icon.svg', 'icon-192.png', 'icon-512.png']
      const dataVersion = (JSON.parse(readFileSync('src/generated/data-index.json', 'utf8')) as { version: string }).version
      const template = readFileSync('scripts/sw-template.js', 'utf8')
      const build = createHash('sha256').update(shell.join('\n')).update(dataVersion).update(template).digest('hex').slice(0, 12)
      this.emitFile({
        type: 'asset',
        fileName: 'sw.js',
        source: template.replace('__BUILD__', build).replace('__DATA_VERSION__', dataVersion).replace('__SHELL__', JSON.stringify(shell)),
      })
    },
  }
}

// https://vite.dev/config/
export default defineConfig({
  base: "/quran-word-trainer/",
  plugins: [react(), serviceWorker()],
  test: {
    include: ["src/**/*.test.ts"],
  },
})
