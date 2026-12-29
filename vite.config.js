import { defineConfig } from 'vite'
import { readFileSync } from 'node:fs'
export default defineConfig({
  base: './',
  build: { assetsInlineLimit: 100000 },
  plugins: [{
    name: 'publish-live-catalog',
    generateBundle() {
      this.emitFile({ type: 'asset', fileName: 'catalog.json', source: readFileSync('data/catalog.json') })
    }
  }]
})
