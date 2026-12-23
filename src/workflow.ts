import { readFileSync } from 'node:fs'
import { parse, type Node } from 'acorn'

export type WorkflowNode = { name: string; type: string; parameters: Record<string, unknown> }
export type Workflow = { name: string; nodes: WorkflowNode[]; settings?: { timezone?: string } }

export function readWorkflow(file: string): Workflow {
  const workflow = JSON.parse(readFileSync(file, 'utf8')) as Workflow
  if (!Array.isArray(workflow?.nodes)) throw new Error(`${file} is not an n8n workflow: it has no nodes`)
  return workflow
}

export const isCode = (node: WorkflowNode) => node.type === 'n8n-nodes-base.code'

export function codeOf(workflow: Workflow, name: string): string {
  const node = workflow.nodes.find((n) => n.name === name)
  if (!node) throw new Error(`there is no node "${name}"`)
  if (!isCode(node)) throw new Error(`"${name}" is not a Code node`)
  if (node.parameters.language && node.parameters.language !== 'javaScript') throw new Error(`"${name}" is not JavaScript`)
  return String(node.parameters.jsCode ?? '')
}

export function withCode(workflow: Workflow, name: string, jsCode: string): Workflow {
  return { ...workflow, nodes: workflow.nodes.map((n) => (n.name === name ? { ...n, parameters: { ...n.parameters, jsCode } } : n)) }
}

// Every acorn node has these. The rest depends on its type.
export type Syntax = Node & Record<string, unknown>

// n8n runs the text as the inside of an async function.
export const parseCode = (code: string): Syntax =>
  parse(code, { ecmaVersion: 'latest', sourceType: 'script', allowReturnOutsideFunction: true, allowAwaitOutsideFunction: true }) as Node as Syntax

const isSyntax = (value: unknown): value is Syntax => typeof (value as Syntax | null)?.type === 'string'

export function walk(node: Syntax, visit: (node: Syntax, parent?: Syntax) => void, parent?: Syntax): void {
  visit(node, parent)
  for (const value of Object.values(node)) for (const child of Array.isArray(value) ? value : [value]) if (isSyntax(child)) walk(child, visit, node)
}
