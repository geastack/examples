import { execFileSync } from 'node:child_process'
import { rmSync, statSync } from 'node:fs'
import { join } from 'node:path'

const output = join(process.env.GEA_TEST_BUILD_DIR, 'windows-app')
const screenshot = join(output, 'counter-jsx.png')
rmSync(output, { recursive: true, force: true })
execFileSync(process.execPath, [process.env.GEA_WINDOWS_DRIVER, 'counter-jsx'], {
  stdio: 'inherit', env: { ...process.env, GEA_WINDOWS_OUTPUT_DIR: output }
})
execFileSync(join(output, 'counter-jsx', 'Counter.exe'), [], {
  stdio: 'inherit', timeout: 60000,
  env: { ...process.env, GEA_WINDOWS_SCREENSHOT: screenshot, GEA_WINDOWS_EXIT_AFTER_MS: '4000' }
})
if (!statSync(screenshot).size) throw new Error('No screenshot drawn')
