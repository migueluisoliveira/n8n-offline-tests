// Asks a real n8n, in a throwaway Docker container without network, what it does with each snippet. Writes answers.json.
// With --check it writes nothing and fails if an answer has changed.
import { spawnSync } from 'node:child_process'
import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { snippets } from './snippets.ts'

const version = '2.40.7'
const answersFile = join(import.meta.dirname, 'answers.json')

const nodes: object[] = []
const connections: Record<string, { main: { node: string; type: 'main'; index: 0 }[][] }> = {}
const add = (from: string | undefined, name: string, type: string, parameters: object, more: object = {}) => {
  nodes.push({ id: name, name, type: 'n8n-nodes-base.' + type, typeVersion: type === 'manualTrigger' ? 1 : 2, position: [0, nodes.length * 100], parameters, ...more })
  if (from) (connections[from] ??= { main: [[]] }).main[0]!.push({ node: name, type: 'main', index: 0 })
}
// In a row, so that "One" and "Empty" have run before the snippets do. "Empty" hands on nothing, so the row doesn't go through it.
add(undefined, 'Start', 'manualTrigger', {})
add('Start', 'One', 'code', { jsCode: 'return [{ json: { n: 5 } }]' })
add('One', 'Seed', 'code', { jsCode: 'return [{ json: { n: 1 } }, { json: { n: 2 } }]' })
add('Seed', 'Empty', 'code', { jsCode: 'return []' })
add('Empty', 'Never', 'code', { jsCode: 'return [{ json: { n: 0 } }]' })
for (const [name, { code, each }] of Object.entries(snippets))
  add('Seed', name, 'code', { jsCode: code, ...(each && { mode: 'runOnceForEachItem' }) }, { onError: 'continueErrorOutput' })

const dir = mkdtempSync(join(tmpdir(), 'ask-n8n-'))
chmodSync(dir, 0o755) // On Linux the user in the container is another one, and mkdtemp lets only the owner in.
writeFileSync(join(dir, 'workflow.json'), JSON.stringify([{ id: 'snippets', name: 'Snippets', active: false, nodes, connections, settings: { executionOrder: 'v1', timezone: 'Europe/Lisbon' } }]))
const script = 'n8n import:workflow --input=/w/workflow.json >&2 && n8n execute --id=snippets --rawOutput'
const run = spawnSync('docker', ['run', '--rm', '--network', 'none', '-v', `${dir}:/w:ro`, '--entrypoint', 'sh', `n8nio/n8n:${version}`, '-c', script], { encoding: 'utf8', maxBuffer: 1e8, timeout: 180_000 })
rmSync(dir, { recursive: true })

type Item = { json: Record<string, unknown> }
type Run = { data: { resultData: { runData: Record<string, { data?: { main: (Item[] | null)[] }; error?: { message: string } }[]> } } }
const from = run.stdout.indexOf('{\n')
if (from < 0) {
  console.error(run.stdout.slice(-3000), run.stderr.slice(-3000))
  process.exit(2)
}
if (process.env.RAW) writeFileSync(process.env.RAW, run.stdout.slice(from))
const { runData } = (JSON.parse(run.stdout.slice(from)) as Run).data.resultData

const answers: Record<string, unknown> = {}
for (const name of Object.keys(snippets)) {
  const run = runData[name]?.[0]
  const [ok, failed] = run?.data?.main ?? []
  // If the code gives back the wrong shape, n8n reports an error and still hands the input on as if all was well. So look at the error first.
  const stops = run?.error?.message ?? failed?.[0]?.json.error
  answers[name] = stops ? { stops } : { items: ok?.map(({ json }) => json) }
}
// Without " [line 1]" and " [item 0]", which say where and not what.
const text = JSON.stringify({ n8n: version, answers }, null, 2).replace(/ \[(line|item) [^\]]*\]/g, '') + '\n'
if (!process.argv.includes('--check')) writeFileSync(answersFile, text)
else if (readFileSync(answersFile, 'utf8') !== text) {
  console.error('The real n8n answers differently now:\n' + text)
  process.exit(1)
}
console.log(`${Object.keys(answers).length} snippets asked, n8n ${version}`)
