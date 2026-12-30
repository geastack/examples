import { build } from 'vite'
import { geaPlugin } from '@geajs/vite-plugin'
import { readFile, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'

const root = new URL('./src/portal/', import.meta.url)
const { output } = await build({
  root: fileURLToPath(root),
  configFile: false,
  publicDir: false,
  logLevel: 'warn',
  plugins: [geaPlugin()],
  build: {
    write: false,
    target: 'es2019',
    cssCodeSplit: false,
    rolldownOptions: {
      input: fileURLToPath(new URL('index.ts', root)),
      output: { format: 'iife' },
    },
  },
})
// Serve one document with the runtime, styles and app available offline.
const html = await readFile(new URL('index.html', root), 'utf8')
const script = output.find((file) => file.type === 'chunk' && file.isEntry).code
const styles = output.find((file) => file.fileName.endsWith('.css')).source
const page = html.replace('/* styles */', () => styles).replace('/* script */', () => script)
await writeFile(new URL('../portal.generated.html', root), page)
