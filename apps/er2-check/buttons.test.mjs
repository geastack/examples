import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import ts from 'typescript'

function load(name, modules) {
  const { outputText } = ts.transpileModule(readFileSync(new URL(name, import.meta.url), 'utf8'), {
    fileName: name,
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      jsx: ts.JsxEmit.React,
      jsxFactory: 'element',
    },
  })
  const exports = {}

  new Function('require', 'exports', 'element', outputText)(
    (id) => {
      if (id.endsWith('.css')) {
        return {}
      }

      assert.ok(id in modules, id)

      return modules[id]
    },
    exports,
    (tag, props, ...children) => ({ tag, props, children }),
  )

  return exports
}

test('diagnostic component handles button events without a button scanner', () => {
  const modules = { '@geastack/core': { Component: class {}, Store: class {} } }
  const { pattern } = (modules['../stores/PatternStore'] = load(
    'src/stores/PatternStore.ts',
    modules,
  ))
  const { Check } = load('src/components/Check.tsx', modules)
  const check = new Check()
  const { onKeyDown, onKeyUp } = check.template().props

  for (const code of ['Boot', 'Power', 'User', 'User']) {
    onKeyDown({ code })
    onKeyUp({ code })
    assert.equal(pattern.inverted, code === 'User')
    assert.equal(check.template().props.class.inverted, pattern.inverted)
  }
})
