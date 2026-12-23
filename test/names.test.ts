import { test } from 'node:test'
import assert from 'node:assert/strict'
import { missingNames } from '../src/names.ts'
import { make } from './make.ts'

const reads = (code: string) => missingNames(make({ It: code })).missing.map((m) => m.reads)
const inExpression = (text: unknown) => missingNames(make({ It: '' }, { Send: { deep: [{ text }] } })).missing.map((m) => m.reads)

test('every way to read a node in code is seen, once', () => {
  assert.deepEqual(reads("$('A').first(); $(\"B\").all(); $(`C`).item; $node['D'].json; $node.E.json; $items('F'); $('A').all(); $('It').all()"), ['A', 'B', 'C', 'D', 'E', 'F'])
})

test('a name in a comment or a text is not read', () => {
  assert.deepEqual(reads(`// $('A')\nconst t = "$('B')"; other('C'); jQuery.D`), [])
})

test('every way to read a node in an expression is seen, however deep', () => {
  assert.deepEqual(inExpression(`=Hi {{ $('A').item.json.x }} {{ $node["B"].json.y }} {{ $node.C.json }} {{ $items("D")[0] }} {{ $('It').item }}`), ['A', 'B', 'C', 'D'])
  assert.deepEqual(inExpression(`={{ $('Reader\\'s card').item.json.x }}`), [`Reader's card`])
})

test('text that is not an expression is not read', () => {
  assert.deepEqual(inExpression(`{{ $('A').item }}`), [])
  assert.deepEqual(inExpression(null), [])
})

test('a name made up while it runs is reported as not checked', () => {
  const made = (code: string) => missingNames(make({ It: code }))
  for (const code of ['$(name).first()', '$(`Step ${n}`).first()', '$node[name].json']) assert.deepEqual(made(code), { missing: [], unclear: ['It'] })
  assert.deepEqual(missingNames(make({}, { Send: { text: '={{ $(name).item }}' } })).unclear, ['Send'])
  assert.deepEqual(made('$items()').unclear, [])
})
