import { parseCode, walk, type Syntax } from './workflow.ts'

export type Removal = { line: number; what: string; text: string; code: string }

const shifted: Record<string, string> = { '<': '<=', '<=': '<', '>': '>=', '>=': '>' }
// Methods that only clean, cut or order. Without them the code still runs, so nothing but a case notices.
const cleaning = new Set(['filter', 'slice', 'trim', 'sort', 'replace', 'replaceAll', 'toLowerCase', 'toUpperCase', 'flat', 'reverse'])

// The same code again and again, each time with one rule taken out.
export function removals(code: string): Removal[] {
  const found: Removal[] = []
  const textOf = (n: Syntax) => code.slice(n.start, n.end)
  walk(parseCode(code), (n, parent) => {
    const change = (part: Syntax, by: string, what: string) => {
      const changed = code.slice(0, part.start) + by + code.slice(part.end)
      parseCode(changed) // Code that no longer runs at all would count as noticed.
      found.push({ line: code.slice(0, part.start).split('\n').length, what, text: textOf(n), code: changed })
    }
    // At the start of a line, "(" would be read as a call of the line before.
    const alone = parent?.type === 'ExpressionStatement'
    const only = (part: unknown, what: string) => change(n, `${alone ? 'void ' : ''}(${textOf(part as Syntax)})`, what)

    if (n.type === 'IfStatement') {
      change(n.test as Syntax, 'false', 'if: never')
      change(n.test as Syntax, 'true', 'if: always')
    } else if (n.type === 'ConditionalExpression') {
      only(n.consequent, '? :, always the first')
      only(n.alternate, '? :, always the second')
    } else if (n.type === 'LogicalExpression') {
      only(n.left, `${n.operator}, only the left side`)
      only(n.right, `${n.operator}, only the right side`)
    } else if (n.type === 'BinaryExpression' && shifted[n.operator as string]) {
      const [left, right, by] = [textOf(n.left as Syntax), textOf(n.right as Syntax), shifted[n.operator as string]!]
      change(n, `${left} ${by} ${right}`, `${n.operator} becomes ${by}`)
    } else if (n.type === 'CallExpression' && !alone) {
      const callee = n.callee as Syntax
      const method = (callee.property as Syntax | undefined)?.name as string
      if (callee.type === 'MemberExpression' && !callee.computed && cleaning.has(method)) change(n, textOf(callee.object as Syntax), `without .${method}()`)
    } else if (n.type === 'ExpressionStatement' && !n.directive) {
      change(n, ';', 'line taken out')
    }
  })
  return found
}
