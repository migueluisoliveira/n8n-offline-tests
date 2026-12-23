import { test } from 'node:test'
import assert from 'node:assert/strict'
import { judge, newlyMissing, unnoticed, type Case } from '../src/suite.ts'
import { make } from './make.ts'

const one = (code: string) => make({ It: code }, { Before: {} })
const verdict = (oldCode: string | undefined, newCode: string, c: Partial<Case>) =>
  judge({ new: one(newCode), ...(oldCode !== undefined && { old: one(oldCode) }), cases: [] }, { name: 'x', node: 'It', ...c } as Case)
const isTwo: Case['check'] = ([out]) => assert.equal(out!.v, 2)
const gives = (v: unknown) => `return [{ json: { v: ${v} } }]`
const wrong = (v: ReturnType<typeof verdict>, why: RegExp) => { assert.equal(v.ok, false); assert.match(v.why!, why) }

test('a renamed node whose old name is still read is found, though every other test copy said ok', () => {
  const code = `return [{ json: { v: $('Write question').first().json.v } }]`
  const before = make({ It: code, 'Write question': 'return []' })
  const after = make({ It: code, Question: 'return []' })
  const c: Case = { name: 'x', node: 'It', nodes: { 'Write question': [{ v: 2 }] }, check: isTwo, old: 'passes' }
  wrong(judge({ old: before, new: after, cases: [c] }, c), /the new version stops: Referenced node doesn't exist/)
  assert.deepEqual(newlyMissing({ old: before, new: after, cases: [c] }), [{ node: 'It', reads: 'Write question' }])
})

test('a missing name the old version already had is not blamed on the change', () => {
  const w = one(`return $('Nope').all()`)
  assert.deepEqual(newlyMissing({ old: w, new: w, cases: [] }), [])
  assert.deepEqual(newlyMissing({ new: w, cases: [] }), [{ node: 'It', reads: 'Nope' }])
  const more = make({ It: `$('Nope'); $('Gone')`, Too: `$('Nope')` }, { Before: {} })
  assert.deepEqual(newlyMissing({ old: w, new: more, cases: [] }), [{ node: 'It', reads: 'Gone' }, { node: 'Too', reads: 'Nope' }])
})

test('the old version has to do what the case says', () => {
  assert.equal(verdict(gives(1), gives(2), { check: isTwo, old: 'fails' }).ok, true)
  assert.equal(verdict(gives(2), gives(2), { check: isTwo, old: 'passes' }).ok, true)
  wrong(verdict(gives(2), gives(2), { check: isTwo, old: 'fails' }), /should have failed, but it passes$/)
  wrong(verdict(gives(1), gives(2), { check: isTwo, old: 'passes' }), /should have passed, but it fails/)
  wrong(verdict(gives(1), gives(2), { check: isTwo }), /doesn't say what the old version does/)
  wrong(verdict(gives(2), gives(1), { check: isTwo, old: 'passes' }), /the new version fails/)
})

test('old code that stops does not count as "fails"', () => {
  const stops = `throw new Error('no title')`
  wrong(verdict(stops, gives(2), { check: isTwo, old: 'fails' }), /should have failed, but it stops: no title/)
  assert.equal(verdict(stops, gives(2), { check: isTwo, old: /no title/ }).ok, true)
  wrong(verdict(stops, gives(2), { check: isTwo, old: /cut off/ }), /should have stopped with \/cut off\/, but it stops: no title/)
  wrong(verdict(gives(1), gives(2), { check: isTwo, old: /Expected values/ }), /but it fails/)
})

test('old code that only trips over a broken case does not count as "fails"', () => {
  wrong(verdict(gives(`$('Before').first().json.v`), gives(2), { check: isTwo, old: 'fails' }), /can't be judged: the code reads "Before"/)
})

test('a typo in the check does not count as "fails"', () => {
  wrong(verdict('return []', gives(2), { check: ([out]) => assert.equal(out!.v, 2), old: 'fails' }), /can't be judged: the check itself went wrong/)
})

test('a check that gives back false instead of using assert is not a pass', () => {
  wrong(verdict(undefined, gives(1), { check: (([out]: { v: number }[]) => out!.v === 2) as never }), /gives something back/)
})

test('a case can want the code to stop', () => {
  const c = { stops: /cut off/, old: 'fails' } as const
  assert.equal(verdict(gives(1), `throw new Error('cut off')`, c).ok, true)
  wrong(verdict(gives(1), gives(1), c), /the new version fails: didn't stop with \/cut off\//)
  wrong(verdict(gives(1), `throw new Error('other')`, c), /the new version stops: other/)
})

test('a case without a check, or with two, is broken', () => {
  wrong(verdict(undefined, gives(1), {}), /either "check" or "stops"/)
  wrong(verdict(undefined, gives(1), { check: isTwo, stops: /x/ }), /either "check" or "stops"/)
})

test('a name in the case that neither version has is a mistake, one that only the other has is not', () => {
  wrong(verdict(gives(2), gives(2), { nodes: { Befor: [] }, check: isTwo, old: 'passes' }), /gives data for "Befor"/)
  wrong(verdict(gives(2), gives(2), { node: 'Itt', check: isTwo, old: 'passes' }), /^there is no node "Itt"/)
  const read = (name: string) => make({ It: `return [{ json: { v: $('${name}').first().json.v } }]`, [name]: '' })
  const c: Case = { name: 'x', node: 'It', nodes: { Question: [{ v: 2 }], 'Write question': [{ v: 2 }] }, check: isTwo, old: 'passes' }
  assert.equal(judge({ old: read('Write question'), new: read('Question'), cases: [c] }, c).ok, true)
})

test('a node the old version does not have needs no "old", and must not have one', () => {
  const suite = { old: make({}), new: one(gives(2)), cases: [] }
  assert.equal(judge(suite, { name: 'x', node: 'It', check: isTwo }).ok, true)
  wrong(judge(suite, { name: 'x', node: 'It', check: isTwo, old: 'fails' }), /has no such node/)
})

test('a rule no case notices is named, one that a case notices is not', () => {
  const code = `const v = $json.v\nif (v > 40) return []\nreturn [{ json: { v } }]`
  const passesTwo: Case = { name: 'two', node: 'It', input: [{ v: 2 }], check: isTwo }
  const suite = { new: one(code), cases: [passesTwo] }
  assert.deepEqual(unnoticed(suite).unnoticed.map((u) => `${u.node} ${u.line} ${u.what}`), ['It 2 if: never', 'It 2 > becomes >='])
  const tooMuch: Case = { name: 'too much', node: 'It', input: [{ v: 41 }], check: (out) => assert.equal(out.length, 0) }
  const onTheLimit: Case = { name: 'on the limit', node: 'It', input: [{ v: 40 }], check: (out) => assert.equal(out.length, 1) }
  assert.deepEqual(unnoticed({ ...suite, cases: [passesTwo, tooMuch, onTheLimit] }), { tried: 3, unnoticed: [] })
})
