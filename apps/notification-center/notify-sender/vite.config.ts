import { defineConfig } from 'vite'
import { geaPlugin } from '@geajs/vite-plugin'

export default defineConfig({
  plugins: [
    geaPlugin({
      ir: process.env.GEA_IR_OUT
        ? { enabled: true, outFile: process.env.GEA_IR_OUT }
        : undefined
    })
  ],
  build: {
    lib: {
      entry: 'index.tsx',
      formats: ['iife'],
      name: 'gea_embedded',
      fileName: () => 'index.js'
    },
    emptyOutDir: true,
    minify: false
  }
})
