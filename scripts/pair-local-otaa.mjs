import {randomBytes} from 'node:crypto'
import {readFileSync, writeFileSync} from 'node:fs'

const file = new URL('../shared/local-otaa.json', import.meta.url)
try {
  const localEui = () => '02' + randomBytes(7).toString('hex')
  writeFileSync(file, JSON.stringify({joinEui: localEui(), devEui: localEui(), appKey: randomBytes(16).toString('hex')}), {flag: 'wx', mode: 0o600})
} catch (error) {
  if (error.code !== 'EEXIST') throw error
}
const config = JSON.parse(readFileSync(file, 'utf8'))
let ts = ''
let header = '#pragma once\n'
for (const name of ['joinEui','devEui','appKey']) {
  const value = config[name]
  if (typeof value !== 'string' || value.length !== (name === 'appKey' ? 32 : 16) || !/^[0-9a-f]+$/i.test(value))
    throw new Error('Bad local ' + name)
  const bytes = [...Buffer.from(value, 'hex')]
  ts += 'export const ' + name + ' = new Uint8Array([' + bytes.join(',') + '])\n'
  if (name !== 'appKey') bytes.reverse()
  header += 'static uint8_t ' + name + '[] = {' + bytes.join(',') + '};\n'
}
writeFileSync(new URL('../shared/local-otaa.ts', import.meta.url), ts, {mode: 0o600})
writeFileSync(new URL('../../targets/targets/esp32-s3/heltec/vision-master-t190/test/local-otaa-key.h', import.meta.url), header, {mode: 0o600})
