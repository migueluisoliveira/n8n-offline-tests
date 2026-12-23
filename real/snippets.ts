// Small pieces of Code node text. The real n8n runs them (ask.ts) and so does src/run.ts, and the answers have to be the same.
// Around them: "Seed" gave {n:1} and {n:2} and is the input. "One" gave {n:5}. "Empty" ran and gave nothing. "Never" didn't run. "Nope" doesn't exist.
export type Snippet = { code: string; each?: true }

const caught = (read: string) => `try { const v = ${read}; return [{ json: { v } }] } catch (e) { return [{ json: { threw: e.message } }] }`
const all = (code: string): Snippet => ({ code })
const each = (code: string): Snippet => ({ code, each: true })

// Is it there or not?
export const names = ['fetch', 'process', 'URL', 'URLSearchParams', 'structuredClone', 'crypto', 'AbortController', 'performance', 'queueMicrotask', 'global', 'module', 'exports',
  'Buffer', 'btoa', 'atob', 'TextEncoder', 'TextDecoder', 'console', 'Intl', 'WebAssembly', 'require', 'setTimeout', 'setInterval', 'setImmediate', 'clearTimeout', 'FormData', 'Blob',
  'DateTime', 'Duration', 'Interval', '$now', '$today', '$input', '$json', '$items', '$node', '$itemIndex', '$workflow', '$getWorkflowStaticData', 'helpers', '$helpers', '$binary', '$data',
  '$env', '$vars', '$secrets', '$execution', '$executionId', '$runIndex', '$prevNode', '$mode', '$nodeId', '$nodeVersion', '$parameter', '$self', '$resumeWebhookUrl', '$webhookId', '$position',
  '$jmespath', '$jmesPath', '$evaluateExpression', '$getNodeParameter', '$getPairedItem', '$fromAI', '$agentInfo', '$thisItem', '$thisItemIndex', '$thisRunIndex', '$if', '$max', '$ifEmpty', '$notAName']

export const snippets: Record<string, Snippet> = {
  // Names
  'unknown node': all(`return [{ json: { v: $('Nope').first().json } }]`),
  'unknown node, caught': all(caught(`$('Nope').first()`)),
  'unknown node, isExecuted': all(caught(`$('Nope').isExecuted`)),
  'unknown node, with ?.': all(caught(`$('Nope')?.first?.()?.json ?? 'fallback'`)),
  'node that did not run': all(`return [{ json: { v: $('Never').first().json } }]`),
  'node that did not run, caught': all(caught(`$('Never').first()`)),
  'node that did not run, all': all(caught(`$('Never').all().length`)),
  'node that did not run, isExecuted': all(caught(`$('Never').isExecuted`)),
  'node that ran, isExecuted': all(caught(`$('Seed').isExecuted`)),
  'node that gave nothing': all(caught(`[typeof $('Empty').first(), $('Empty').all().length, $('Empty').isExecuted]`)),
  'misspelled method': all(caught(`$('Seed').frist()`)),
  // Reading
  'first, last, all': all(caught(`[$('Seed').first().json.n, $('Seed').last().json.n, $('Seed').all().length]`)),
  'input': all(caught(`[$input.all().length, $input.first().json.n, $input.last().json.n, items.length]`)),
  'itemMatching': all(caught(`$('Seed').itemMatching(1).json.n`)),
  'item, all at once': all(caught(`$('Seed').item.json.n`)),
  'item of a single one, all at once': all(caught(`$('One').item.json.n`)),
  '$input.item, all at once': all(caught(`$input.item.json.n`)),
  '$json, all at once': all(caught(`$json.n`)),
  '$itemIndex, all at once': all(caught(`$itemIndex`)),
  '$node': all(caught(`$node['One'].json.n`)),
  '$node, unknown': all(caught(`$node['Nope'].json.n`)),
  '$items': all(caught(`$items('Seed').length`)),
  'changing the input stays inside': all(`$input.first().json.n = 77; return [{ json: { v: $input.first().json.n, seed: $('Seed').first().json.n } }]`),
  'not changed by the node before': all(caught(`$input.first().json.n`)),
  'a change to another node stays': all(`$('One').first().json.n = 9; return [{ json: { v: $('One').first().json.n } }]`),
  // Giving back, all at once
  'gives an object': all(`return { a: 1 }`),
  'gives an object with json': all(`return { json: { a: 1 } }`),
  'gives plain objects': all(`return [{ a: 1 }, { a: 2 }]`),
  'gives an extra key': all(`return [{ json: { a: 1 }, b: 2 }]`),
  'gives one item without json': all(`return [{ json: { a: 1 } }, { b: 2 }]`),
  'gives text': all(`return 'x'`),
  'gives numbers': all(`return [1, 2]`),
  'gives null': all(`return null`),
  'gives nothing back': all(`const x = 1`),
  'gives an empty list': all(`return []`),
  'gives a list as json': all(`return [{ json: [1, 2] }]`),
  'gives text as json': all(`return [{ json: 'x' }]`),
  'gives null as json': all(`return [{ json: null }]`),
  'gives values JSON does not have': all(`return [{ json: { date: new Date(0), missing: undefined, nan: NaN, fn: () => 1, map: new Map([[1, 2]]) } }]`),
  'gives a luxon date': all(`return [{ json: { at: DateTime.fromISO('2026-12-01T10:00:00Z', { zone: 'utc' }) } }]`),
  'await': all(`const v = await Promise.resolve(3); return [{ json: { v } }]`),
  'throws': all(`throw new Error('cut off')`),
  'gives an empty item': all(`return [{ json: { a: 1 } }, {}]`),
  'gives a paired item': all(`return [{ json: { a: 1 }, pairedItem: 0 }]`),
  'gives a list in a list': all(`return [[{ json: { a: 1 } }]]`),
  'gives null in a list': all(`return [null]`),
  'gives a date as json': all(`return [{ json: new Date(0) }]`),
  // One at a time
  'each: reading': each(`return { json: { n: $json.n, i: $itemIndex, input: $input.item.json.n, seed: $('Seed').item.json.n, one: $('One').first().json.n } }`),
  'each: gives a plain object': each(`return { n: $json.n }`),
  'each: gives a list': each(`return [{ json: { n: 1 } }]`),
  'each: leaves one out': each(`if ($json.n === 1) return null; return { json: { n: $json.n } }`),
  'each: gives nothing back': each(`const x = 1`),
  'each: gives text': each(`return 'x'`),
  'each: gives an extra key': each(`return { json: { a: 1 }, b: 2 }`),
  'each: $input.all': each(`return { json: { v: $input.all().length } }`),
  'each: $input.first': each(`return { json: { v: $input.first().json.n } }`),
  'each: $input.last': each(`return { json: { v: $input.last().json.n } }`),
  'each: gives a number': each(`return 1`),
  'each: gives text as json': each(`return { json: 'x' }`),
  'each: items': each(`return { json: { v: typeof items, item: typeof item } }`),
  // What there is
  'require': all(caught(`typeof require('fs')`)),
  'new Function': all(caught(`new Function('return 1')()`)),
  'date, today, zone': all(caught(`[$now.constructor.name, $today.toISO().slice(10, 19), $now.zoneName, DateTime.now().zoneName, $workflow.name]`)),
  'static data': all(caught(`Object.keys($getWorkflowStaticData('global')).length`)),
  'this': all(caught(`typeof this.helpers.httpRequest`)),
  ...Object.fromEntries(names.map((name) => ['typeof ' + name, all(`return [{ json: { v: typeof ${name} } }]`)])),
}
