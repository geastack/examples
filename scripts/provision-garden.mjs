import { readFileSync, writeFileSync, chmodSync } from 'node:fs'

const version = process.argv[2] ?? '1.1.0'
if (!['1.1.0', '1.0.4'].includes(version)) throw new Error('Expected 1.1.0 or 1.0.4')
const profile = version === '1.0.4' ? 'garden-e290-v104' : 'garden-e290'
const config = JSON.parse(readFileSync(new URL('../shared/' + profile + '.local.json', import.meta.url), 'utf8'))
if (config.region !== 'EU868' || config.version !== version) throw new Error('Unexpected region or version')
const fields = {}
for (const name of ['devEui', 'joinEui', 'appKey', 'nwkKey']) {
  if (name === 'nwkKey' && version === '1.0.4') {
    fields.nwkKey = 'export const nwkKey = new Uint8Array(0)\n'
    continue
  }
  const hex = config[name]
  if (typeof hex !== 'string' || hex.length !== (name.endsWith('Key') ? 32 : 16) || !/^[0-9a-f]+$/i.test(hex))
    throw new Error('Invalid ' + name)
  fields[name] = 'export const ' + name + ' = new Uint8Array([' + [...Buffer.from(hex, 'hex')].join(',') + '])\n'
}
const output = new URL('../shared/garden-otaa.ts', import.meta.url)
writeFileSync(output, Object.values(fields).join('') + 'export const version = ' + JSON.stringify(version) + '\n', { mode: 0o600 })
chmodSync(output, 0o600)
// The receive-only test needs only the public device identifier.
writeFileSync(new URL('../shared/garden-device.ts', import.meta.url), fields.devEui, {mode: 0o600})
