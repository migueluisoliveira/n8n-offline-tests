import vm from 'node:vm'
import { DateTime, Duration, Interval, Settings } from 'luxon'
import { codeOf, type Workflow } from './workflow.ts'

export type Data = Record<string, unknown>
export type Situation = {
  input?: Data[] // what comes in, without the "json" around it. One empty item if left out
  nodes?: Record<string, Data[] | null> // what other nodes gave. null: didn't run
  now?: string
  timezone?: string
  http?: (request: Data) => unknown // answers this.helpers.httpRequest. Throw to let the request fail
  staticData?: Data
  also?: Record<string, unknown> // anything else the code reads, such as $execution or $env
}
export type Result = { items: Data[]; staticData: Data } | { stops: string }

// The case doesn't say something the code needs. Never an answer about the code.
export class BrokenCase extends Error {}

// n8n has these and this tool doesn't. Undefined would be a wrong answer, so reading one is a broken case.
const notOffered = ['setTimeout', 'setInterval', 'setImmediate', 'clearTimeout', 'FormData', 'global', 'module', '$env', '$vars', '$execution', '$executionId', '$runIndex', '$prevNode', '$mode',
  '$nodeId', '$nodeVersion', '$parameter', '$self', '$resumeWebhookUrl', '$position', '$jmespath', '$jmesPath', '$evaluateExpression', '$getPairedItem', '$fromAI', '$thisItemIndex', '$thisRunIndex']

type Item = { json: Data }
type Inside = { parse: (text: string) => unknown; error: (message: string) => Error; resolve: (value: unknown) => unknown; reject: (error: unknown) => unknown }

export function runNode(workflow: Workflow, name: string, situation: Situation = {}): Result {
  const code = codeOf(workflow, name)
  for (const other of Object.keys(situation.nodes ?? {})) if (!workflow.nodes.some((n) => n.name === other)) throw new BrokenCase(`gives data for "${other}", but there is no such node`)
  const each = workflow.nodes.find((n) => n.name === name)!.parameters.mode === 'runOnceForEachItem'
  const input = situation.input ?? [{}]
  const staticData = structuredClone(situation.staticData ?? {})
  if (!each) {
    const { value, stops, staticData: after } = runOnce(workflow, code, situation, input, staticData)
    const wrong = stops ?? wrongList(value)
    return wrong ? { stops: wrong } : { items: listOf(value), staticData: after }
  }
  const items: Data[] = []
  let kept = staticData
  for (let index = 0; index < input.length; index++) {
    const { value, stops, staticData: after } = runOnce(workflow, code, situation, input, kept, index)
    const wrong = stops ?? wrongItem(value)
    if (wrong) return { stops: wrong }
    kept = after
    if (value !== null && value !== undefined) items.push(((value as Item).json ?? value) as Data)
  }
  return { items, staticData: kept }
}

const isObject = (value: unknown): value is Data => typeof value === 'object' && value !== null
const itemKeys = new Set(['json', 'binary', 'pairedItem', 'error'])

// What n8n says about the shape of what the code gives back, in its own words. See real/answers.json.
function wrongList(value: unknown): string | undefined {
  if (value === null) return
  if (!isObject(value)) return "Code doesn't return items properly"
  const list = Array.isArray(value) ? value : [value]
  if (list.some((item) => !isObject(item) || Array.isArray(item))) return "Code doesn't return items properly"
  if (!list.some((item) => 'json' in item)) return
  for (const item of list as Data[]) {
    const unknown = Object.keys(item).find((key) => !itemKeys.has(key))
    if (unknown) return 'json' in item ? 'Invalid output format' : `Unknown top-level item key: ${unknown}`
    if (!('json' in item)) return 'Inconsistent item format'
    if (!isObject(item.json) || Array.isArray(item.json)) return "A 'json' property isn't an object"
  }
}

function listOf(value: unknown): Data[] {
  if (value === null) return []
  return ((Array.isArray(value) ? value : [value]) as Data[]).map((item) => ('json' in item ? (item.json as Data) : item))
}

function wrongItem(value: unknown): string | undefined {
  if (value === null || value === undefined) return
  const json = isObject(value) && 'json' in value ? value.json : value
  if (!isObject(json) || Array.isArray(json)) return "A 'json' property isn't an object"
}

type Once = { value?: unknown; stops?: string; staticData: Data }

// Runs the text once. Everything happens before this returns: there is no network and no timer, so nothing is left to wait for.
function runOnce(workflow: Workflow, code: string, situation: Situation, input: Data[], staticData: Data, index?: number): Once {
  let broken: BrokenCase | undefined
  // Kept as well as thrown, because the code may catch it.
  const refuse = (message: string): never => {
    broken ??= new BrokenCase(message)
    throw broken
  }
  // An ordinary global object. On the usual kind, names that are only made when read count as not defined.
  const context = vm.createContext(vm.constants.DONT_CONTEXTIFY, { microtaskMode: 'afterEvaluate' })
  // Data and errors are made inside, so that "instanceof Array" and "instanceof Error" work there.
  const inside = vm.runInContext(
    '({ parse: JSON.parse, error: (message) => new Error(message), resolve: (value) => Promise.resolve(value), reject: (error) => Promise.reject(error) })',
    context,
  ) as Inside
  const copy = (value: unknown) => (value === undefined ? undefined : inside.parse(JSON.stringify(value)))
  const itemsOf = (list: Data[]) => copy(list.map((json) => ({ json }))) as Item[]
  const at = index ?? 0

  const reader = (name: string, items: Item[]) => {
    const whole = (method: string, read: () => unknown) => (...which: unknown[]) => (which.length ? refuse(`reads .${method}() of "${name}" with a run or branch, which this tool doesn't offer`) : read())
    // n8n knows which item came from which. A case doesn't say, so only the clear ones are answered.
    const matching = (i: number) => (items.length === 1 ? items[0] : items.length === input.length ? items[i] : refuse(`reads the matching item of "${name}", but ${items.length} items for ${input.length} don't show which one that is`))
    return {
      first: whole('first', () => items[0]),
      last: whole('last', () => items.at(-1)),
      all: whole('all', () => items),
      itemMatching: matching,
      isExecuted: true,
      get item() { return matching(at) },
      get params() { return refuse(`reads the settings of "${name}", which this tool doesn't offer`) },
      get context() { return refuse(`reads the context of "${name}", which this tool doesn't offer`) },
      get pairedItem() { return refuse(`reads .pairedItem of "${name}", which this tool doesn't offer`) },
    }
  }
  const readers = new Map<string, object>()
  const didNotRun = (name: string) => {
    const stop = () => { throw inside.error(`Node '${name}' hasn't been executed`) }
    return { first: stop, last: stop, all: stop, itemMatching: stop, isExecuted: false, get item() { return stop() } }
  }
  const node = (name: string) => {
    if (!workflow.nodes.some((n) => n.name === name)) throw inside.error("Referenced node doesn't exist")
    const items = situation.nodes?.[name]
    if (items === undefined) return refuse(`the code reads "${name}", but the case doesn't say what that node gave (null if it didn't run)`)
    if (!readers.has(name)) readers.set(name, items === null ? didNotRun(name) : reader(name, itemsOf(items)))
    return readers.get(name) as ReturnType<typeof reader>
  }

  const items = itemsOf(input)
  const onlyAllAtOnce = (method: string) => () => { throw inside.error(`Can't use .${method}() here`) }
  const $input = { ...(index === undefined ? { first: () => items[0], last: () => items.at(-1), all: () => items } : { first: onlyAllAtOnce('first'), last: onlyAllAtOnce('last'), all: onlyAllAtOnce('all') }), item: items[at] }

  const instant = situation.now === undefined ? undefined : DateTime.fromISO(situation.now, { zone: situation.timezone ?? 'utc' }).toMillis()
  if (Number.isNaN(instant)) throw new BrokenCase(`"now" is not a date: ${situation.now}`)
  const millis = () => instant ?? refuse('the code reads the time or uses luxon, so the case needs "now"')
  const clock = () => DateTime.fromMillis(millis(), { zone: situation.timezone ?? refuse('the code uses luxon, so the cases need a "timezone"') })
  const state = copy(staticData) as Data
  const request = (options: unknown) => {
    if (!situation.http) return refuse('the code sends a request, so the case needs "http"')
    try {
      return inside.resolve(copy(situation.http(JSON.parse(JSON.stringify(options)) as Data)))
    } catch (error) {
      return inside.reject(inside.error((error as Error).message))
    }
  }
  const helpers = new Proxy({ httpRequest: request }, { get: (target, key) => (key in target ? target.httpRequest : refuse(`uses helpers.${String(key)}, which this tool doesn't offer`)) })

  const there: Record<string, unknown> = {
    $: node,
    $input,
    $json: items[at]?.json,
    $itemIndex: at,
    ...(index === undefined ? { items } : { item: items[at] }),
    $items: (name?: string) => (name === undefined ? items : node(name).all()),
    $node: new Proxy({}, { get: (_, name) => ({ get json() { return (node(String(name)).item as Item).json } }) }),
    $workflow: copy({ name: workflow.name }),
    $getWorkflowStaticData: () => state,
    helpers,
    require: (name: string) => { throw inside.error(`Module '${name}' is disallowed`) },
    console: Object.fromEntries(['log', 'info', 'warn', 'error', 'debug'].map((method) => [method, () => {}])),
    Buffer, btoa, atob, TextEncoder, TextDecoder,
    ...situation.also,
  }
  const global = context as object
  for (const [key, value] of Object.entries(there)) Object.defineProperty(global, key, { value, writable: true, configurable: true })
  const onRead = (key: string, get: () => unknown) => key in there || Object.defineProperty(global, key, { get, configurable: true })
  for (const key of notOffered) onRead(key, () => refuse(`the code reads ${key}, which the case doesn't give (under "also")`))
  for (const [key, value] of Object.entries({ DateTime, Duration, Interval })) onRead(key, () => (clock(), value))
  onRead('$now', clock)
  onRead('$today', () => clock().startOf('day'))

  const once: Once = { staticData }
  let settled = false
  // As text, because an object of the inside wouldn't equal the same object out here. n8n sends it as JSON as well.
  const done = (text: string | undefined) => { settled = true; once.value = text === undefined ? undefined : JSON.parse(text) }
  const failed = (message: string) => { settled = true; once.stops = message }
  const start = vm.runInContext(
    `(now, that, done, failed) => {
      Date = new Proxy(Date, { construct: (D, given, as) => Reflect.construct(D, given.length ? given : [now()], as), apply: (D) => new D(now()).toString(), get: (D, key) => (key === 'now' ? now : Reflect.get(D, key)) })
      globalThis.__run = (code) => code.call(that).then((value) => done(JSON.stringify(value)), (error) => failed(String(error?.message ?? error)))
    }`,
    context,
  ) as (...all: unknown[]) => void
  start(millis, { helpers }, done, failed)

  const [before, zone] = [Settings.now, Settings.defaultZone]
  if (instant !== undefined) Settings.now = millis
  if (situation.timezone) Settings.defaultZone = situation.timezone
  try {
    vm.runInContext(`__run(async function () {${code}\n})`, context, { timeout: 2000 })
  } catch (error) {
    failed((error as Error).message) // doesn't compile, or never ends
  } finally {
    Settings.now = before
    Settings.defaultZone = zone
  }
  if (broken) throw broken
  if (!settled) throw new BrokenCase('the code waits for something that never comes')
  once.staticData = JSON.parse(JSON.stringify(state)) as Data
  return once
}
