import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { BrokenCase, runNode } from '../src/run.ts'
import { names, snippets } from '../real/snippets.ts'

type Answer = { items: unknown[] } | { stops: string }
const { answers } = JSON.parse(readFileSync(new URL('../real/answers.json', import.meta.url), 'utf8')) as { answers: Record<string, Answer> }
const other = ['Seed', 'One', 'Empty', 'Never'].map((name) => ({ name, type: 'n8n-nodes-base.code', parameters: {} }))

const ours = (name: string): Answer | 'refused' => {
  const { code, each } = snippets[name]!
  const node = { name, type: 'n8n-nodes-base.code', parameters: { jsCode: code, ...(each && { mode: 'runOnceForEachItem' }) } }
  const nodes = { Seed: [{ n: 1 }, { n: 2 }], One: [{ n: 5 }], Empty: [], Never: null }
  try {
    const result = runNode({ name: 'Snippets', nodes: [...other, node] }, name, { input: nodes.Seed, nodes, now: '2026-12-01T10:00:00Z', timezone: 'Europe/Lisbon' })
    return 'stops' in result ? { stops: result.stops } : { items: result.items }
  } catch (error) {
    if (error instanceof BrokenCase) return 'refused'
    throw error
  }
}

test('every snippet was asked of the real n8n, and no answer is left over', () => {
  assert.deepEqual(Object.keys(answers), Object.keys(snippets))
})

for (const name of Object.keys(snippets).filter((name) => !name.startsWith('typeof ')))
  test(`same answer as the real n8n: ${name}`, () => assert.deepEqual(ours(name), answers[name]))

test('a name n8n does not have is not there, and one it has is there or refused, never quietly undefined', () => {
  const refused: string[] = []
  for (const name of names) {
    const mine = ours('typeof ' + name)
    if (mine === 'refused') refused.push(name)
    else assert.deepEqual(mine, answers['typeof ' + name], name)
  }
  for (const name of refused) assert.notDeepEqual(answers['typeof ' + name], { items: [{ v: 'undefined' }] }, name)
  assert.equal(refused.length, 27)
})
