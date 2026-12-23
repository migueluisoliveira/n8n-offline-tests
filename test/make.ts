import type { Workflow } from '../src/workflow.ts'

// A made-up workflow: Code nodes by name, and anything else as "name: parameters".
export function make(code: Record<string, string>, others: Record<string, object> = {}, each: string[] = []): Workflow {
  return {
    name: 'Made up',
    nodes: [
      ...Object.entries(code).map(([name, jsCode]) => ({ name, type: 'n8n-nodes-base.code', parameters: { jsCode, ...(each.includes(name) && { mode: 'runOnceForEachItem' }) } })),
      ...Object.entries(others).map(([name, parameters]) => ({ name, type: 'n8n-nodes-base.httpRequest', parameters: parameters as Record<string, unknown> })),
    ],
  }
}
