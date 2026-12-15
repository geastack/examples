import {randomBytes} from 'node:crypto'
import {writeFileSync} from 'node:fs'

// Generate once per pair. Rebuilding one endpoint must leave its peer paired.
const file = new URL('../shared/garden-key.ts', import.meta.url)
writeFileSync(file, 'export const key = new Uint8Array([' + [...randomBytes(32)].join(',') + '])\n',
  {flag: 'wx', mode: 0o600})
