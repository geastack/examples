import { join } from 'node:path'
import { readFileSync, readdirSync } from 'node:fs'
import { existsSync } from 'node:fs'
export default function register({ checkout, add }) {
  const examples = checkout('examples', 'apps')
  for (const group of ['apps', 'tools']) {
    for (const app of readdirSync(join(examples, group)).sort()) {
      const manifest = join(examples, group, app, 'package.json')
      if (!existsSync(manifest)) continue
      const scripts = JSON.parse(readFileSync(manifest, 'utf8')).scripts ?? {}
      for (const script of ['test', 'test:native', 'check'])
        if (scripts[script]) add('examples', `${app} ${script}`, join(examples, group, app), ['npm', 'run', script])
    }
  }
}
