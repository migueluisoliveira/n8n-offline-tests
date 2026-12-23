import { test } from 'node:test'
import assert from 'node:assert/strict'
import { removals } from '../src/rules.ts'

const changed = (code: string) => removals(code).map((r) => `${r.what} -> ${r.code}`)

test('every kind of rule is taken out', () => {
  assert.deepEqual(changed('if (a) b = 1'), ['if: never -> if (false) b = 1', 'if: always -> if (true) b = 1', 'line taken out -> if (a) ;'])
  assert.deepEqual(changed('return a ? b : c'), ['? :, always the first -> return (b)', '? :, always the second -> return (c)'])
  assert.deepEqual(changed('return a ?? b'), ['??, only the left side -> return (a)', '??, only the right side -> return (b)'])
  assert.deepEqual(['<', '<=', '>', '>='].flatMap((o) => changed(`return a ${o} b`)), ['< becomes <= -> return a <= b', '<= becomes < -> return a < b', '> becomes >= -> return a >= b', '>= becomes > -> return a > b'])
  assert.deepEqual(changed('return a.trim()'), ['without .trim() -> return a'])
  assert.deepEqual(changed('a.sort()'), ['line taken out -> ;'])
  assert.deepEqual(changed('return a.b?.slice(0, 2)'), ['without .slice() -> return a.b'])
})

test('what is not a rule stays', () => {
  assert.deepEqual(changed(`'use strict'\nconst a = b + 1\nreturn f(a.map(g), a[trim]())`), [])
})

test('taking out a side at the start of a line does not turn the line before into a call', () => {
  assert.deepEqual(changed('let x = f\na && g()').slice(-2), ['&&, only the left side -> let x = f\nvoid (a)', '&&, only the right side -> let x = f\nvoid (g())'])
})

test('the line and the text say where it was', () => {
  const [first] = removals('const a = 1\n\nif (a > 2) return []')
  assert.deepEqual([first!.line, first!.text], [3, 'if (a > 2) return []'])
})

test('code with await and return outside a function can be read', () => {
  assert.equal(removals('await a; return b').length, 1)
})
