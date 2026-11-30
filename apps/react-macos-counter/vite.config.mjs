import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { geaEmptyIrPlugin } from '@geastack/vite-plugin-apple-native'

const require = createRequire(import.meta.url)
const core = process.env.GEA_CORE_DIR ?? dirname(require.resolve('@geastack/core/package.json'))
const { geaModuleGraphPlugins } = await import(
  pathToFileURL(join(core, 'scripts/gea-vite-module-graph-plugin.mjs')).href
)
const production = (entry, file) => join(dirname(require.resolve(entry)), 'cjs', file)

export default {
  resolve: {
    alias: [
      { find: /^react$/, replacement: production('react', 'react.production.js') },
      { find: /^react-dom$/, replacement: production('react-dom', 'react-dom.production.js') },
      { find: /^react-dom\/client$/, replacement: production('react-dom/client', 'react-dom-client.production.js') },
      { find: /^scheduler$/, replacement: production('scheduler', 'scheduler.production.js') }
    ]
  },
  plugins: [geaEmptyIrPlugin(), ...geaModuleGraphPlugins({ entryReachableOnly: true })],
  build: {
    // A production ES bundle with no remaining imports or exports still has
    // module semantics. Preserve that distinction for the native compiler.
    rollupOptions: { output: { footer: 'export {};' } },
    lib: {
      entry: fileURLToPath(new URL('./index.ts', import.meta.url)),
      formats: ['es'],
      fileName: () => 'index.js'
    }
  }
}
