import { isCode, parseCode, walk, type Syntax, type Workflow } from './workflow.ts'

export type MissingName = { node: string; reads: string }

// The names a workflow reads that no node has. n8n only notices when it gets there.
export function missingNames(workflow: Workflow): { missing: MissingName[]; unclear: string[] } {
  const known = new Set(workflow.nodes.map((n) => n.name))
  const missing: MissingName[] = []
  const unclear: string[] = []
  for (const node of workflow.nodes) {
    const found = isCode(node) ? inCode(String(node.parameters.jsCode ?? '')) : inExpressions(node.parameters)
    for (const reads of new Set(found.names)) if (!known.has(reads)) missing.push({ node: node.name, reads })
    if (found.unclear) unclear.push(node.name)
  }
  return { missing, unclear }
}

type Found = { names: string[]; unclear: boolean }

function inCode(code: string): Found {
  const found: Found = { names: [], unclear: false }
  const add = (name: Syntax | undefined) => {
    if (name?.type === 'Literal') found.names.push(String(name.value))
    else if (name?.type === 'TemplateLiteral' && !(name.expressions as Syntax[]).length) found.names.push((name.quasis as { value: { cooked: string } }[])[0]!.value.cooked)
    else if (name) found.unclear = true
  }
  walk(parseCode(code), (n) => {
    const target = (n.callee ?? n.object) as Syntax | undefined
    if (target?.type !== 'Identifier') return
    if (n.type === 'CallExpression' && (target.name === '$' || target.name === '$items')) add((n.arguments as Syntax[])[0])
    if (n.type === 'MemberExpression' && target.name === '$node') {
      const property = n.property as Syntax
      if (n.computed) add(property)
      else found.names.push(String(property.name))
    }
  })
  return found
}

// An expression is any text that starts with "=". Read as text, because n8n mixes code and plain words in it.
function inExpressions(value: unknown): Found {
  if (typeof value === 'string') {
    if (!value.startsWith('=')) return { names: [], unclear: false }
    const quoted = [...value.matchAll(/\$(?:items)?\(\s*(['"`])((?:\\.|(?!\1).)*)\1|\$node\[\s*(['"`])((?:\\.|(?!\3).)*)\3\s*\]|\$node\.([\w$]+)/g)]
    const names = quoted.map((m) => (m[2] ?? m[4] ?? m[5]!).replace(/\\(.)/g, '$1'))
    return { names, unclear: /\$(?:items)?\(\s*[^'"`\s)]|\$node\[\s*[^'"`\s]/.test(value) }
  }
  if (typeof value !== 'object' || value === null) return { names: [], unclear: false }
  const inside = Object.values(value).map(inExpressions)
  return { names: inside.flatMap((f) => f.names), unclear: inside.some((f) => f.unclear) }
}
