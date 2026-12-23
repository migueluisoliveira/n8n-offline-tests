import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { BrokenCase, runNode, type Situation } from '../src/run.ts'
import { make } from './make.ts'

const run = (code: string, situation: Situation = {}, each = false) => runNode(make({ It: code }, { Before: {} }, each ? ['It'] : []), 'It', situation)
const value = (code: string, situation?: Situation) => {
  const result = run(`return [{ json: { v: ${code} } }]`, situation)
  return 'stops' in result ? result : result.items[0]!.v
}
const refuses = (code: string, message: RegExp, situation?: Situation, each?: boolean) =>
  assert.throws(() => run(code, situation, each), (error) => error instanceof BrokenCase && message.test(error.message), code)

test('a node the case says nothing about is a broken case, even if the code catches everything', () => {
  refuses(`try { $('Before').first() } catch {} return []`, /reads "Before", but the case doesn't say/)
  refuses(`return [{ json: { v: $('Before').isExecuted } }]`, /reads "Before"/)
})

test('data for a node that does not exist is a broken case', () => {
  refuses('return []', /gives data for "Befor", but there is no such node/, { nodes: { Befor: [] } })
})

test('the time has to be in the case, so a test cannot depend on the day it runs', () => {
  for (const read of ['Date.now()', 'new Date()', 'Date()', '$now', '$today', 'DateTime.now()']) refuses(`return [{ json: { v: ${read} } }]`, /needs "now"/)
  refuses('return [{ json: { v: $now } }]', /need a "timezone"/, { now: '2026-12-01T10:00:00Z' })
  refuses('return []', /"now" is not a date: soon/, { now: 'soon' })
  const at = { now: '2026-12-01T10:00:00Z', timezone: 'Europe/Lisbon' }
  assert.equal(value('Date.now()', at), Date.UTC(2026, 11, 1, 10))
  assert.equal(value('new Date()', at), '2026-12-01T10:00:00.000Z')
  assert.equal(value('Date().slice(0, 15)', at), 'Tue Dec 01 2026')
  assert.equal(value('$now.toISO()', at), '2026-12-01T10:00:00.000+00:00')
  assert.equal(value('DateTime.now().toMillis()', at), Date.UTC(2026, 11, 1, 10))
})

test('a fixed date needs no "now"', () => {
  assert.equal(value('new Date(0)'), '1970-01-01T00:00:00.000Z')
  assert.equal(value('new Date(0) instanceof Date'), true)
})

test('"now" without an offset is in the timezone of the cases, and today starts there', () => {
  const at = { now: '2026-07-01T00:30', timezone: 'Europe/Lisbon' }
  assert.equal(value('new Date().toISOString()', at), '2026-06-30T23:30:00.000Z')
  assert.equal(value('$today.toISO()', at), '2026-07-01T00:00:00.000+01:00')
  assert.equal(value(`DateTime.fromISO('2026-07-01').toISO()`, { ...at, timezone: 'Asia/Tokyo' }), '2026-07-01T00:00:00.000+09:00')
  assert.equal(value('new Date().toISOString()', { now: at.now }), '2026-07-01T00:30:00.000Z')
})

test('the clock of one case does not stay for the next', () => {
  value('$now', { now: '2026-12-01T10:00:00Z', timezone: 'Asia/Tokyo' })
  refuses('return [{ json: { v: $now } }]', /needs "now"/)
})

test('a request needs an answer in the case, and a failing one can be caught', () => {
  const ask = `await this.helpers.httpRequest({ url: 'https://model.example', body: { q: 1 } })`
  refuses(`return [{ json: { v: ${ask} } }]`, /needs "http"/)
  assert.deepEqual(value(ask, { http: (request) => ({ asked: request.url }) }), { asked: 'https://model.example' })
  assert.equal(value(ask, { http: () => undefined }), undefined)
  const fails = { http: () => { throw new Error('503') } }
  assert.deepEqual(value(ask, fails), { stops: '503' })
  assert.equal(value(`${ask}.catch((e) => e instanceof Error && e.message)`, fails), '503')
  refuses(`return [{ json: { v: typeof this.helpers.httpRequestWithAuthentication } }]`, /helpers.httpRequestWithAuthentication/)
})

test('something n8n has and this tool does not is a broken case, unless the case gives it', () => {
  refuses('return [{ json: { v: $execution.id } }]', /reads \$execution/)
  refuses('return [{ json: { v: typeof $env } }]', /reads \$env/)
  assert.equal(value('$execution.id', { also: { $execution: { id: '12' } } }), '12')
  for (const read of ['params', 'context', 'pairedItem']) refuses(`return [{ json: { v: $('Before').${read} } }]`, /doesn't offer/, { nodes: { Before: [{}] } })
  refuses(`return [{ json: { v: $('Before').first(0, 1) } }]`, /with a run or branch/, { nodes: { Before: [{}] } })
})

test('which item belongs to which is only answered when there is no doubt', () => {
  const read = `return { json: { v: $('Before').item.json.n } }`
  const input = [{}, {}]
  const seen = (nodes: Situation['nodes']) => { const r = run(read, { input, nodes }, true); return 'items' in r && r.items.map((i) => i.v) }
  assert.deepEqual(seen({ Before: [{ n: 5 }] }), [5, 5])
  assert.deepEqual(seen({ Before: [{ n: 1 }, { n: 2 }] }), [1, 2])
  refuses(read, /3 items for 2 don't show/, { input, nodes: { Before: [{}, {}, {}] } }, true)
})

test('code that never ends or never answers is stopped', () => {
  assert.match((run('while (true) {}') as { stops: string }).stops, /timed out/)
  refuses('await new Promise(() => {}); return []', /waits for something that never comes/)
})

// In a process of its own: Node's test runner keeps track of every await, and crashes when one is cut off halfway.
test('code that keeps waiting for the next thing is stopped, twice in a row', () => {
  const script = `import { runNode } from ${JSON.stringify(new URL('../src/run.ts', import.meta.url).href)}
    const w = { name: 'x', nodes: [{ name: 'It', type: 'n8n-nodes-base.code', parameters: { jsCode: 'while (true) await null' } }] }
    console.log(runNode(w, 'It').stops, runNode(w, 'It').stops)`
  const { status, stdout } = spawnSync(process.execPath, ['--input-type=module', '-e', script], { encoding: 'utf8' })
  assert.equal(status, 0)
  assert.equal(stdout.match(/timed out/g)?.length, 2)
})

test('code that does not compile stops', () => {
  assert.match((run('return [') as { stops: string }).stops, /Unexpected token/)
})

test('a comment on the last line does not swallow what comes after', () => {
  assert.deepEqual(run('return [] // done'), { items: [], staticData: {} })
})

test('static data is handed on, also from item to item, and the case keeps its own', () => {
  const staticData = { seen: 1 }
  const count = `const s = $getWorkflowStaticData('global'); s.seen++; return `
  assert.deepEqual(run(count + '[]', { staticData }), { items: [], staticData: { seen: 2 } })
  assert.deepEqual(run(count + 'null', { staticData, input: [{}, {}] }, true), { items: [], staticData: { seen: 3 } })
  assert.deepEqual(staticData, { seen: 1 })
})

test('the code cannot change the data of the case', () => {
  const input = [{ n: 1 }]
  run('$input.first().json.n = 2; return $input.all()', { input })
  assert.deepEqual(input, [{ n: 1 }])
})

test('without input there is one empty item, as from a trigger', () => {
  assert.deepEqual(run('return $input.all()'), { items: [{}], staticData: {} })
})

test('lists are lists and errors are errors inside the code', () => {
  assert.equal(value(`$('Before').all() instanceof Array`, { nodes: { Before: [{}] } }), true)
  assert.equal(value(`(() => { try { $('Nope') } catch (e) { return e instanceof Error } })()`), true)
})

test('$items reads the input, or a node by name', () => {
  assert.deepEqual(value(`[$items().length, $items('Before').length]`, { input: [{}, {}], nodes: { Before: [{}, {}, {}] } }), [2, 3])
})

test('only JavaScript Code nodes can run', () => {
  assert.throws(() => runNode(make({}, { Before: {} }), 'Before'), /not a Code node/)
  assert.throws(() => runNode(make({}), 'It'), /no node "It"/)
  const python = make({ It: '' })
  python.nodes[0]!.parameters.language = 'python'
  assert.throws(() => runNode(python, 'It'), /not JavaScript/)
  const said = make({ It: 'return []' })
  said.nodes[0]!.parameters.language = 'javaScript'
  assert.deepEqual(runNode(said, 'It'), { items: [], staticData: {} })
})
