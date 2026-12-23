#!/usr/bin/env node
import { missingNames } from './names.ts'
import { judge, newlyMissing, readSuite, unnoticed } from './suite.ts'
import { readWorkflow } from './workflow.ts'

const usage = `n8n-offline-tests run <cases.mjs>         all cases, on the old and the new version
n8n-offline-tests rules <cases.mjs>       takes rules out one at a time and shows the ones no case notices
n8n-offline-tests names <workflow.json>   names that are read but don't exist`

const [command, file, ...rest] = process.argv.slice(2)
// On one line, and not longer than this.
const short = (text: string, most: number) => { const line = text.replace(/\s+/g, ' '); return line.length > most ? line.slice(0, most - 1) + '…' : line }
const say = (line: string) => console.log(line)

// Gives back whether everything is fine.
async function main(file: string): Promise<boolean> {
  if (command === 'names') {
    const { missing, unclear } = missingNames(readWorkflow(file))
    for (const { node, reads } of missing) say(`"${node}" reads "${reads}", which doesn't exist`)
    for (const node of unclear) say(`"${node}" makes up a name while it runs, so that one wasn't checked`)
    if (!missing.length) say(unclear.length ? 'every other name exists' : 'every name exists')
    return !missing.length
  }
  const suite = await readSuite(file)
  const verdicts = suite.cases.map((c) => judge(suite, c))
  const gone = newlyMissing(suite)
  const wrong = verdicts.filter((v) => !v.ok).length
  const fine = !wrong && !gone.length
  if (command === 'run' || !fine) {
    for (const v of verdicts) {
      say(`${v.ok ? 'ok   ' : 'WRONG'} ${v.case.node}: ${v.case.name}${v.ok && v.old ? ` (old: ${v.old.is})` : ''}`)
      if (!v.ok) say(`      ${short(v.why!, 200)}`)
    }
    for (const { node, reads } of gone) say(`WRONG "${node}" reads "${reads}", which doesn't exist in the new version`)
    say(`\n${verdicts.length} cases, ${wrong} wrong${gone.length ? `, ${gone.length} missing name${gone.length > 1 ? 's' : ''}` : ''}`)
    if (command === 'rules') say('Rules are only taken out once everything is right.')
    return fine
  }
  const result = unnoticed(suite)
  for (const u of result.unnoticed) say(`${u.node}, line ${u.line}: ${u.what}\n      ${short(u.text, 100)}`)
  say(`${result.unnoticed.length ? '\n' : ''}${result.tried} rules taken out, ${result.unnoticed.length} not noticed by any case`)
  return !result.unnoticed.length
}

if (!['run', 'rules', 'names'].includes(command!) || !file || rest.length) {
  console.error(usage)
  process.exitCode = 2
} else {
  try {
    process.exitCode = (await main(file)) ? 0 : 1
  } catch (error) {
    console.error((error as Error).message)
    process.exitCode = 2
  }
}
