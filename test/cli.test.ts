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
  assert.deepEqual(cli('run', cases), {
    status: 0,
    stderr: '',
    stdout: `ok    Read answer: a yes is a yes (old: passes)
ok    Read answer: a no comes with its reason (old: passes)
ok    Read answer: an unreadable answer is never a yes (old: fails)
ok    Read answer: a book over the limit is not bought (old: fails)
ok    Late books: a book due today is not late (old: fails)
ok    Late books: three days late are three days (old: fails)

6 cases, 0 wrong
`,
  })
})

test('rules names what the example forgets, and that is not a success', () => {
  assert.deepEqual(cli('rules', cases), {
    status: 1,
    stderr: '',
    stdout: `Read answer, line 8: <= becomes <
      request.price <= LIMIT
Read answer, line 10: ? :, always the second
      buy ? \`We'll buy "\${request.title}".\` : \`Sorry, no: \${why}\`

13 rules taken out, 2 not noticed by any case
`,
  })
})

test('without an old version, and with every rule noticed, both are a success', () => {
  const write = (dir: string, name: string, text: string) => writeFileSync(join(dir, name), text)
  const node = (name: string, jsCode: string) => ({ name, type: 'n8n-nodes-base.code', parameters: { jsCode } })
  changed('library-new.json', 'Town', 'Town', (dir) => {
    write(dir, 'w.json', JSON.stringify({ name: 'w', nodes: [node('It', 'return $json.v > 1 ? [{ json: {} }] : []'), node('Else', 'return $(name).all()')] }))
    const c = (v: number, n: number) => `{ name: 'v ${v}', node: 'It', input: [{ v: ${v} }], check: (out) => { if (out.length !== ${n}) assert.fail('x '.repeat(200)) } }`
    write(dir, 'w.mjs', `import assert from 'node:assert/strict'; export default { new: 'w.json', cases: [${c(1, 0)}, ${c(2, 1)}] }`)
    assert.deepEqual(cli('run', join(dir, 'w.mjs')), { status: 0, stderr: '', stdout: 'ok    It: v 1\nok    It: v 2\n\n2 cases, 0 wrong\n' })
    assert.deepEqual(cli('rules', join(dir, 'w.mjs')), { status: 0, stderr: '', stdout: '3 rules taken out, 0 not noticed by any case\n' })
    assert.equal(cli('names', join(dir, 'w.json')).stdout, `"Else" makes up a name while it runs, so that one wasn't checked\nevery other name exists\n`)
    write(dir, 'w.mjs', `import assert from 'node:assert/strict'; export default { new: 'w.json', cases: [${c(1, 1)}] }`)
    assert.equal(cli('run', join(dir, 'w.mjs')).stdout, `WRONG It: v 1\n      ${('the new version fails: ' + 'x '.repeat(200)).slice(0, 199)}…\n\n1 cases, 1 wrong\n`)
    write(dir, 'w.mjs', `export default { new: 'w.json', cases: [] }`)
    assert.equal(cli('run', join(dir, 'w.mjs')).status, 2)
  })
})

test('one missing name is enough to be wrong, even if every case passes', () => {
  changed('library-new.json', "$('Write question').first().json.reader", "$('Question').first().json.reader", (dir) => {
    const { status, stdout } = cli('run', join(dir, 'library.cases.mjs'))
    assert.equal(status, 1)
    assert.match(stdout, /\nWRONG "Tell reader" reads "Question", which doesn't exist in the new version\n\n6 cases, 0 wrong, 1 missing name\n$/)
  })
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
    assert.equal(names.stdout, `"Read answer" reads "Write question", which doesn't exist\n"Tell reader" reads "Write question", which doesn't exist\n`)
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
  assert.match(cli().stderr, /^n8n-offline-tests run <cases.mjs>/)
  assert.match(cli('names', join(root, 'package.json')).stderr, /not an n8n workflow/)
  assert.match(cli('run', join(root, 'src/names.ts')).stderr, /needs a default export/)
})
