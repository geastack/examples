import { defineConfig } from 'vite'
import { geaPlugin } from '@geajs/vite-plugin'

const web = process.env.GEA_EMBEDDED_TARGET === 'web'

export default defineConfig({
  plugins: [geaPlugin()],
  build: {
    lib: {
      entry: 'index.tsx',
      formats: [web ? 'es' : 'iife'],
      ...(web ? {} : { name: 'gea_embedded' }),
      fileName: () => (web ? 'app.js' : 'index.js')
    },
    outDir: 'dist',
    emptyOutDir: true,
    minify: false
  }
})
