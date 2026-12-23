import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const root = join(import.meta.dirname, '..')
const cli = (...args: string[]) => {
  const { status, stdout, stderr } = spawnSync(process.execPath, [join(root, 'src/cli.ts'), ...args], { encoding: 'utf8' })
  return { status, stdout, stderr }
}
const cases = join(root, 'examples/library.cases.mjs')

// A copy of the example, with one file changed.
function changed(file: string, from: string, to: string, use: (dir: string) => void) {
  const dir = mkdtempSync(join(tmpdir(), 'offline-tests-'))
  try {
    cpSync(join(root, 'examples'), dir, { recursive: true })
    const text = readFileSync(join(dir, file), 'utf8')
    assert.ok(text.includes(from))
    writeFileSync(join(dir, file), text.replaceAll(from, to))
    use(dir)
  } finally {
    rmSync(dir, { recursive: true })
  }
}

test('the example passes', () => {
  const { status, stdout } = cli('run', cases)
  assert.equal(status, 0)
  assert.match(stdout, /an unreadable answer is never a yes \(old: fails\)/)
  assert.match(stdout, /6 cases, 0 wrong/)
})

test('rules names what the example forgets, and that is not a success', () => {
  const { status, stdout } = cli('rules', cases)
  assert.equal(status, 1)
  assert.match(stdout, /line 8: <= becomes <\n +request\.price <= LIMIT/)
  assert.match(stdout, /13 rules taken out, 2 not noticed/)
})

test('a renamed node is found in the code and in the expression nobody tests', () => {
  changed('library-new.json', '"name": "Write question"', '"name": "Question"', (dir) => {
    const { status, stdout } = cli('run', join(dir, 'library.cases.mjs'))
    assert.equal(status, 1)
    assert.match(stdout, /WRONG Read answer: a yes is a yes\n +the new version stops: Referenced node doesn't exist/)
    assert.match(stdout, /WRONG "Tell reader" reads "Write question"/)
    assert.match(stdout, /6 cases, 4 wrong, 2 missing names/)
    const names = cli('names', join(dir, 'library-new.json'))
    assert.equal(names.status, 1)
    assert.match(names.stdout, /"Tell reader" reads "Write question", which doesn't exist/)
  })
})

test('no rule is taken out while a case is wrong', () => {
  changed('library.cases.mjs', `old: 'passes'`, `old: 'fails'`, (dir) => {
    const { status, stdout } = cli('rules', join(dir, 'library.cases.mjs'))
    assert.equal(status, 1)
    assert.match(stdout, /Rules are only taken out once everything is right/)
    assert.doesNotMatch(stdout, /rules taken out/)
  })
})

test('two cases with one name are refused', () => {
  changed('library.cases.mjs', 'a no comes with its reason', 'a yes is a yes', (dir) => {
    const { status, stderr } = cli('run', join(dir, 'library.cases.mjs'))
    assert.equal(status, 2)
    assert.match(stderr, /two cases are called "a yes is a yes"/)
  })
})

test('names says when everything is there', () => {
  assert.deepEqual(cli('names', join(root, 'examples/library-new.json')), { status: 0, stdout: 'every name exists\n', stderr: '' })
})

test('wrong use is neither right nor wrong: exit 2', () => {
  for (const args of [[], ['run'], ['walk', cases], ['run', cases, 'more'], ['run', 'nope.mjs'], ['names', join(root, 'package.json')], ['run', join(root, 'src/names.ts')]]) assert.equal(cli(...args).status, 2, args.join(' '))
  assert.match(cli('names', join(root, 'package.json')).stderr, /not an n8n workflow/)
  assert.match(cli('run', join(root, 'src/names.ts')).stderr, /needs a default export/)
})
