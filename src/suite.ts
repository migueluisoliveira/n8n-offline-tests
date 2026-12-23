import { AssertionError } from 'node:assert'
import { dirname, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { missingNames, type MissingName } from './names.ts'
import { removals, type Removal } from './rules.ts'
import { BrokenCase, runNode, type Data, type Situation } from './run.ts'
import { codeOf, readWorkflow, withCode, type Workflow } from './workflow.ts'

export type Case = Omit<Situation, 'timezone'> & {
  name: string
  node: string
  check?: (items: Data[], more: { staticData: Data }) => void // uses node:assert
  stops?: RegExp // instead of check: the code has to stop with this message
  old?: 'passes' | 'fails' | RegExp // what the old version does. A RegExp: it stops with this message
}
export type Suite = { new: Workflow; old?: Workflow; timezone?: string; cases: Case[] }

export type Outcome = { is: 'passes' } | { is: 'fails' | 'stops' | 'broken'; why: string }
export type Verdict = { case: Case; ok: boolean; new: Outcome; old?: Outcome; why?: string }

export async function readSuite(file: string): Promise<Suite> {
  const written = ((await import(pathToFileURL(resolve(file)).href)) as { default?: { new: string; old?: string; timezone?: string; cases: Case[] } }).default
  if (!written?.new || !written.cases?.length) throw new Error(`${file} needs a default export with "new" and "cases"`)
  const read = (path: string) => readWorkflow(resolve(dirname(file), path))
  const names = written.cases.map((c) => c.name)
  const twice = names.find((name, i) => names.indexOf(name) !== i)
  if (twice) throw new Error(`two cases are called "${twice}"`)
  return { new: read(written.new), ...(written.old && { old: read(written.old) }), ...(written.timezone && { timezone: written.timezone }), cases: written.cases }
}

const messageOf = (error: unknown) => String((error as Error)?.message ?? error).trim().split('\n')[0]!

export function outcomeOf(workflow: Workflow, c: Case, timezone?: string): Outcome {
  if (!c.check === !c.stops) return { is: 'broken', why: 'a case needs either "check" or "stops"' }
  try {
    // A node that only the other version has is no mistake. judge() sees to names that neither has.
    const nodes = Object.fromEntries(Object.entries(c.nodes ?? {}).filter(([name]) => workflow.nodes.some((n) => n.name === name)))
    const result = runNode(workflow, c.node, { ...c, nodes, ...(timezone && { timezone }) })
    if ('stops' in result) return c.stops?.test(result.stops) ? { is: 'passes' } : { is: 'stops', why: result.stops }
    if (c.stops) return { is: 'fails', why: `didn't stop with ${c.stops}` }
    const given: unknown = c.check!(result.items, { staticData: result.staticData })
    if (given !== undefined) return { is: 'broken', why: 'the check gives something back, which nobody looks at. Use node:assert' }
    return { is: 'passes' }
  } catch (error) {
    if (error instanceof AssertionError) return { is: 'fails', why: messageOf(error) }
    if (error instanceof BrokenCase) return { is: 'broken', why: error.message }
    return { is: 'broken', why: `the check itself went wrong: ${messageOf(error)}` }
  }
}

const has = (workflow: Workflow | undefined, name: string) => workflow?.nodes.some((n) => n.name === name) ?? false
const inWords = (o: Outcome) => (o.is === 'passes' ? 'passes' : o.is === 'broken' ? `can't be judged: ${o.why}` : `${o.is}: ${o.why}`)

export function judge(suite: Suite, c: Case): Verdict {
  const wrong = (why: string, outcome: Outcome, old?: Outcome): Verdict => ({ case: c, ok: false, new: outcome, ...(old && { old }), why })
  const broken = (why: string) => wrong(why, { is: 'broken', why })
  const unknown = Object.keys(c.nodes ?? {}).find((name) => !has(suite.new, name) && !has(suite.old, name))
  if (unknown) return broken(`gives data for "${unknown}", but there is no such node`)
  if (!has(suite.new, c.node)) return broken(`there is no node "${c.node}"`)

  const now = outcomeOf(suite.new, c, suite.timezone)
  if (now.is !== 'passes') return wrong(`the new version ${inWords(now)}`, now)
  if (!has(suite.old, c.node)) return c.old ? wrong('says what the old version does, but that has no such node', now) : { case: c, ok: true, new: now }
  if (!c.old) return wrong('doesn\'t say what the old version does ("old")', now)
  const before = outcomeOf(suite.old!, c, suite.timezone)
  const asSaid = c.old instanceof RegExp ? before.is === 'stops' && c.old.test(before.why) : before.is === c.old
  return asSaid ? { case: c, ok: true, new: now, old: before } : wrong(`the old version should have ${c.old instanceof RegExp ? `stopped with ${c.old}` : c.old === 'fails' ? 'failed' : 'passed'}, but it ${inWords(before)}`, now, before)
}

// Names nobody has. If the old version already had the problem, it isn't this change's fault: "names" shows those.
export function newlyMissing(suite: Suite): MissingName[] {
  const before = suite.old ? missingNames(suite.old).missing : []
  return missingNames(suite.new).missing.filter((m) => !before.some((b) => b.node === m.node && b.reads === m.reads))
}

export type Unnoticed = Removal & { node: string }

// Takes the rules out of the new version one at a time. Only makes sense when all cases pass.
export function unnoticed(suite: Suite): { tried: number; unnoticed: Unnoticed[] } {
  let tried = 0
  const found: Unnoticed[] = []
  for (const node of new Set(suite.cases.map((c) => c.node))) {
    const cases = suite.cases.filter((c) => c.node === node)
    for (const removal of removals(codeOf(suite.new, node))) {
      tried++
      const without = withCode(suite.new, node, removal.code)
      if (cases.every((c) => outcomeOf(without, c, suite.timezone).is === 'passes')) found.push({ node, ...removal })
    }
  }
  return { tried, unnoticed: found }
}
