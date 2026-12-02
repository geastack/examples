import { defineConfig, type Plugin } from 'vite'
import { geaPlugin } from '@geajs/vite-plugin'
import { gzipSync, constants } from 'node:zlib'
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { relayMockApi } from './mock/api.ts'

// Writes a `.gz` next to every emitted file. The device serves only the
// gzipped bytes (scripts/emit-device-assets.mjs embeds them).
function gzipSiblings(): Plugin {
  let outDir = 'dist'
  return {
    name: 'relay-gzip-siblings',
    apply: 'build',
    configResolved(config) {
      outDir = config.build.outDir
    },
    closeBundle() {
      const walk = (dir: string): string[] =>
        readdirSync(dir).flatMap((name) => {
          const full = join(dir, name)
          return statSync(full).isDirectory() ? walk(full) : [full]
        })
      for (const file of walk(outDir)) {
        if (file.endsWith('.gz')) continue
        const gz = gzipSync(readFileSync(file), { level: constants.Z_BEST_COMPRESSION })
        writeFileSync(`${file}.gz`, gz)
      }
    }
  }
}

export default defineConfig({
  plugins: [geaPlugin(), relayMockApi(), gzipSiblings()],
  server: { port: 5181 },
  preview: { port: 5182 },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    target: 'es2020',
    cssCodeSplit: false,
    modulePreload: false,
    assetsInlineLimit: 0,
    sourcemap: false,
    reportCompressedSize: true,
    rollupOptions: {
      output: {
        entryFileNames: 'assets/app-[hash].js',
        chunkFileNames: 'assets/[name]-[hash].js',
        assetFileNames: 'assets/[name]-[hash][extname]'
      }
    }
  }
})
