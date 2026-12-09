/**
 * Formula language: tokenizer + Pratt parser + evaluator. No eval / new Function, ever.
 *
 * GRAMMAR (precedence low → high)
 *   ternary  := or ( '?' ternary ':' ternary )?
 *   or       := and ( '||' and )*
 *   and      := cmp ( '&&' cmp )*
 *   cmp      := add ( ('<'|'<='|'=='|'!='|'>='|'>') add )?
 *   add      := mul ( ('+'|'-') mul )*
 *   mul      := unary ( ('*'|'/'|'%') unary )*
 *   unary    := ('-'|'!') unary | postfix
 *   postfix  := primary ( '(' args ')' )?        -- calls only on paths (function names)
 *   primary  := NUMBER | path | '(' ternary ')'
 *   path     := IDENT ( '.' SEGMENT )*
 *   SEGMENT  := IDENT, where segments after a '.' may contain '-' when followed by a letter
 *               (so `game.alarm-level` works; write `a - b` with spaces for subtraction)
 *
 * VALUES: numbers only. Booleans are 1/0. Division/modulo by zero → 0.
 * FUNCTIONS: min max floor ceil round abs clamp(x,lo,hi) rand(a,b)
 * AGGREGATES: <root>.sum(STAT) / .avg / .max / .min for root actors | group | party
 * WORDS: `and` `or` `not` work like && || !.
 * CALCS: calc.<id> is another named formula (Adventure.calcs), evaluated in the same scope.
 * VARIABLES: resolved by FormulaEnv (see env.ts). Also visits.<sceneId> (times entered) and turns (choices taken).
 */

export type Ast =
  | { kind: 'num'; value: number }
  | { kind: 'path'; parts: string[]; pos: number }
  | { kind: 'unary'; op: '-' | '!'; arg: Ast }
  | { kind: 'binary'; op: string; left: Ast; right: Ast }
  | { kind: 'ternary'; cond: Ast; then: Ast; else: Ast }
  | { kind: 'call'; callee: string[]; args: Ast[]; pos: number }

export type ParseResult = { ok: true; ast: Ast } | { ok: false; error: string; pos: number }

type Tok =
  | { t: 'num'; v: number; pos: number }
  | { t: 'path'; parts: string[]; pos: number }
  | { t: 'op'; v: string; pos: number }
  | { t: 'eof'; pos: number }

const OPS = ['<=', '>=', '==', '!=', '&&', '||', '+', '-', '*', '/', '%', '<', '>', '!', '?', ':', '(', ')', ',']
const isIdStart = (c: string) => /[A-Za-z_]/.test(c)
const isIdChar = (c: string) => /[A-Za-z0-9_]/.test(c)

class FormulaSyntaxError extends Error {
  pos: number
  constructor(message: string, pos: number) {
    super(message)
    this.pos = pos
  }
}

/** Plain-word operators: `a and b`, `a or b`, `not a` (same as && || !). */
const WORD_OPS: Record<string, string> = { and: '&&', or: '||', not: '!' }

function tokenize(src: string): Tok[] {
  const toks: Tok[] = []
  let i = 0
  while (i < src.length) {
    const c = src[i]
    if (/\s/.test(c)) {
      i++
      continue
    }
    if (/[0-9]/.test(c) || (c === '.' && /[0-9]/.test(src[i + 1] ?? ''))) {
      const start = i
      while (i < src.length && /[0-9.]/.test(src[i])) i++
      const v = Number(src.slice(start, i))
      if (Number.isNaN(v)) throw new FormulaSyntaxError(`Bad number "${src.slice(start, i)}"`, start)
      toks.push({ t: 'num', v, pos: start })
      continue
    }
    if (isIdStart(c)) {
      const start = i
      const parts: string[] = []
      let seg = ''
      while (i < src.length && isIdChar(src[i])) seg += src[i++]
      parts.push(seg)
      while (src[i] === '.' && isIdStart(src[i + 1] ?? '')) {
        i++
        seg = ''
        while (i < src.length) {
          if (isIdChar(src[i])) seg += src[i++]
          else if (src[i] === '-' && /[A-Za-z]/.test(src[i + 1] ?? '') && seg.length > 0) seg += src[i++]
          else break
        }
        parts.push(seg)
      }
      const word = parts.length === 1 ? WORD_OPS[parts[0].toLowerCase()] : undefined
      if (word) toks.push({ t: 'op', v: word, pos: start })
      else toks.push({ t: 'path', parts, pos: start })
      continue
    }
    const op = OPS.find((o) => src.startsWith(o, i))
    if (op) {
      toks.push({ t: 'op', v: op, pos: i })
      i += op.length
      continue
    }
    throw new FormulaSyntaxError(`Unexpected character "${c}"`, i)
  }
  toks.push({ t: 'eof', pos: src.length })
  return toks
}

function parseTokens(toks: Tok[]): Ast {
  let p = 0
  const peek = () => toks[p]
  const isOp = (v: string) => {
    const t = toks[p]
    return t.t === 'op' && t.v === v
  }
  const expect = (v: string) => {
    if (!isOp(v)) throw new FormulaSyntaxError(`Expected "${v}"`, peek().pos)
    p++
  }

  function ternary(): Ast {
    const cond = or()
    if (isOp('?')) {
      p++
      const then = ternary()
      expect(':')
      const els = ternary()
      return { kind: 'ternary', cond, then, else: els }
    }
    return cond
  }
  function binaryLevel(next: () => Ast, ops: string[], single = false): () => Ast {
    return () => {
      let left = next()
      while (true) {
        const t = peek()
        if (t.t === 'op' && ops.includes(t.v)) {
          p++
          left = { kind: 'binary', op: t.v, left, right: next() }
          if (single) break
        } else break
      }
      return left
    }
  }
  function unary(): Ast {
    const t = peek()
    if (t.t === 'op' && (t.v === '-' || t.v === '!')) {
      p++
      return { kind: 'unary', op: t.v, arg: unary() }
    }
    return postfix()
  }
  function postfix(): Ast {
    const t = peek()
    if (t.t === 'path') {
      p++
      if (isOp('(')) {
        p++
        const args: Ast[] = []
        if (!isOp(')')) {
          args.push(ternary())
          while (isOp(',')) {
            p++
            args.push(ternary())
          }
        }
        expect(')')
        return { kind: 'call', callee: t.parts, args, pos: t.pos }
      }
      return { kind: 'path', parts: t.parts, pos: t.pos }
    }
    return primary()
  }
  function primary(): Ast {
    const t = peek()
    if (t.t === 'num') {
      p++
      return { kind: 'num', value: t.v }
    }
    if (t.t === 'op' && t.v === '(') {
      p++
      const e = ternary()
      expect(')')
      return e
    }
    if (t.t === 'eof') throw new FormulaSyntaxError('Unexpected end of formula', t.pos)
    throw new FormulaSyntaxError(`Unexpected "${t.t === 'op' ? t.v : '?'}"`, t.pos)
  }
  const mul = binaryLevel(unary, ['*', '/', '%'])
  const add = binaryLevel(mul, ['+', '-'])
  const cmp = binaryLevel(add, ['<', '<=', '==', '!=', '>=', '>'], true)
  const and = binaryLevel(cmp, ['&&'])
  const or = binaryLevel(and, ['||'])

  const ast = ternary()
  if (peek().t !== 'eof') throw new FormulaSyntaxError('Unexpected extra input', peek().pos)
  return ast
}

const parseCache = new Map<string, ParseResult>()

/** Parse a formula string (cached). */
export function parseFormula(src: string): ParseResult {
  const cached = parseCache.get(src)
  if (cached) return cached
  let result: ParseResult
  try {
    result = { ok: true, ast: parseTokens(tokenize(src)) }
  } catch (e) {
    if (e instanceof FormulaSyntaxError) result = { ok: false, error: e.message, pos: e.pos }
    else throw e
  }
  if (parseCache.size > 2000) parseCache.clear()
  parseCache.set(src, result)
  return result
}

/** Variable resolver supplied by the engine so the evaluator stays independent of RunState. */
export interface FormulaEnv {
  variable(parts: string[]): number | undefined // undefined = unknown variable
  aggregate(root: string, fn: 'sum' | 'avg' | 'max' | 'min', statId: string): number | undefined
  rand(min: number, max: number): number
  warn(message: string): void
}

export const FUNCTIONS = ['min', 'max', 'floor', 'ceil', 'round', 'abs', 'clamp', 'rand'] as const
export const AGG_ROOTS = ['actors', 'group', 'party'] as const
export const AGG_FNS = ['sum', 'avg', 'max', 'min'] as const

const truthy = (n: number) => n !== 0
const b = (x: boolean) => (x ? 1 : 0)

export function evaluateAst(ast: Ast, env: FormulaEnv): number {
  switch (ast.kind) {
    case 'num':
      return ast.value
    case 'path': {
      const v = env.variable(ast.parts)
      if (v === undefined) {
        env.warn(`Unknown variable "${ast.parts.join('.')}"`)
        return 0
      }
      return v
    }
    case 'unary': {
      const a = evaluateAst(ast.arg, env)
      return ast.op === '-' ? -a : b(!truthy(a))
    }
    case 'ternary':
      return truthy(evaluateAst(ast.cond, env)) ? evaluateAst(ast.then, env) : evaluateAst(ast.else, env)
    case 'binary': {
      if (ast.op === '&&') return b(truthy(evaluateAst(ast.left, env)) && truthy(evaluateAst(ast.right, env)))
      if (ast.op === '||') return b(truthy(evaluateAst(ast.left, env)) || truthy(evaluateAst(ast.right, env)))
      const l = evaluateAst(ast.left, env)
      const r = evaluateAst(ast.right, env)
      switch (ast.op) {
        case '+':
          return l + r
        case '-':
          return l - r
        case '*':
          return l * r
        case '/':
          return r === 0 ? 0 : l / r
        case '%':
          return r === 0 ? 0 : l % r
        case '<':
          return b(l < r)
        case '<=':
          return b(l <= r)
        case '==':
          return b(l === r)
        case '!=':
          return b(l !== r)
        case '>=':
          return b(l >= r)
        case '>':
          return b(l > r)
      }
      return 0
    }
    case 'call': {
      if (ast.callee.length === 2 && (AGG_ROOTS as readonly string[]).includes(ast.callee[0]) && (AGG_FNS as readonly string[]).includes(ast.callee[1])) {
        const arg = ast.args[0]
        if (!arg || arg.kind !== 'path' || arg.parts.length !== 1) {
          env.warn(`${ast.callee.join('.')}() needs a stat name, e.g. ${ast.callee.join('.')}(STR)`)
          return 0
        }
        const v = env.aggregate(ast.callee[0], ast.callee[1] as 'sum', arg.parts[0])
        if (v === undefined) {
          env.warn(`Unknown stat "${arg.parts[0]}"`)
          return 0
        }
        return v
      }
      const name = ast.callee.join('.')
      const args = ast.args.map((a) => evaluateAst(a, env))
      switch (name) {
        case 'min':
          return args.length ? Math.min(...args) : 0
        case 'max':
          return args.length ? Math.max(...args) : 0
        case 'floor':
          return Math.floor(args[0] ?? 0)
        case 'ceil':
          return Math.ceil(args[0] ?? 0)
        case 'round':
          return Math.round(args[0] ?? 0)
        case 'abs':
          return Math.abs(args[0] ?? 0)
        case 'clamp':
          return Math.min(Math.max(args[0] ?? 0, args[1] ?? -Infinity), args[2] ?? Infinity)
        case 'rand':
          return env.rand(Math.trunc(args[0] ?? 0), Math.trunc(args[1] ?? 0))
      }
      env.warn(`Unknown function "${name}"`)
      return 0
    }
  }
}

/** Parse + evaluate. Syntax errors warn and return 0. */
export function evaluateFormula(src: string, env: FormulaEnv): number {
  const r = parseFormula(src)
  if (!r.ok) {
    env.warn(`Formula error in "${src}": ${r.error} at ${r.pos}`)
    return 0
  }
  const v = evaluateAst(r.ast, env)
  return Number.isFinite(v) ? v : 0
}

export interface KnownNames {
  stats: string[]
  tags: string[]
  items: string[]
  enemies: string[]
  bindings: string[]
  currencies?: string[]
  nodes?: string[]
  calcs?: string[]
}

const CHAR_ROOTS = ['initiator', 'acting', 'self', 'source']
const CHAR_FIELDS = ['hp', 'maxHp', 'alive']

/** Static check for the editor/validation: syntax errors, unknown variables and functions, with positions. */
export function checkFormula(src: string, known: KnownNames): { pos: number; message: string }[] {
  const r = parseFormula(src)
  if (!r.ok) return [{ pos: r.pos, message: r.error }]
  const problems: { pos: number; message: string }[] = []
  const stats = new Set(known.stats)
  const tags = new Set(known.tags)
  const checkCharField = (field: string | undefined, rest: string[], pos: number, full: string) => {
    if (field === undefined) return problems.push({ pos, message: `"${full}" needs a field, e.g. ${full}.hp` })
    if (CHAR_FIELDS.includes(field) || stats.has(field) || tags.has(field)) return
    if (field === 'items' && rest.length === 1) {
      if (!known.items.includes(rest[0])) problems.push({ pos, message: `Unknown item "${rest[0]}"` })
      return
    }
    if (field === 'tagged' && rest.length === 1) {
      if (!tags.has(rest[0])) problems.push({ pos, message: `Unknown tag "${rest[0]}"` })
      return
    }
    if (field === 'money' && rest.length === 1) {
      if (!(known.currencies ?? []).includes(rest[0])) problems.push({ pos, message: `Unknown currency "${rest[0]}"` })
      return
    }
    problems.push({ pos, message: `Unknown stat or tag "${field}" in "${full}"` })
  }
  const visit = (a: Ast): void => {
    switch (a.kind) {
      case 'num':
        return
      case 'unary':
        return visit(a.arg)
      case 'binary':
        visit(a.left)
        return visit(a.right)
      case 'ternary':
        visit(a.cond)
        visit(a.then)
        return visit(a.else)
      case 'call': {
        const name = a.callee.join('.')
        if (a.callee.length === 2 && (AGG_ROOTS as readonly string[]).includes(a.callee[0])) {
          if (!(AGG_FNS as readonly string[]).includes(a.callee[1])) problems.push({ pos: a.pos, message: `Unknown function "${name}"` })
          const arg = a.args[0]
          if (!arg || arg.kind !== 'path' || arg.parts.length !== 1) problems.push({ pos: a.pos, message: `${name}() needs a stat name` })
          else if (!stats.has(arg.parts[0])) problems.push({ pos: arg.pos, message: `Unknown stat "${arg.parts[0]}"` })
          return
        }
        if (!(FUNCTIONS as readonly string[]).includes(name)) problems.push({ pos: a.pos, message: `Unknown function "${name}"` })
        a.args.forEach(visit)
        return
      }
      case 'path': {
        const [root, field, ...rest] = a.parts
        const full = a.parts.join('.')
        if (CHAR_ROOTS.includes(root) || known.bindings.includes(root)) return void checkCharField(field, rest, a.pos, full)
        if (root === 'game' || root === 'node') {
          if (!field) problems.push({ pos: a.pos, message: `"${root}" needs a tag name, e.g. ${root}.alarm` })
          else if (!tags.has(field)) problems.push({ pos: a.pos, message: `Unknown tag "${field}"` })
          return
        }
        if (root === 'encounter') {
          if (field !== 'enemies') problems.push({ pos: a.pos, message: `Use encounter.enemies or encounter.enemies.<enemyId>` })
          else if (rest[0] && !known.enemies.includes(rest[0])) problems.push({ pos: a.pos, message: `Unknown enemy "${rest[0]}"` })
          return
        }
        if ((AGG_ROOTS as readonly string[]).includes(root)) {
          if (field === 'tagged') {
            if (!rest[0] || !tags.has(rest[0])) problems.push({ pos: a.pos, message: `Use ${root}.tagged.<item tag>` })
            return
          }
          if (root === 'party' && field === 'money') {
            if (!rest[0] || !(known.currencies ?? []).includes(rest[0])) problems.push({ pos: a.pos, message: `Use party.money.<currency>` })
            return
          }
          if (!['count', 'alive'].includes(field ?? '')) problems.push({ pos: a.pos, message: `Use ${root}.count or ${root}.alive` })
          return
        }
        if (root === 'calc') {
          if (!field || a.parts.length !== 2) problems.push({ pos: a.pos, message: 'Use calc.<calculation id>' })
          else if (known.calcs && !known.calcs.includes(field)) problems.push({ pos: a.pos, message: `Unknown calculation "${field}"` })
          return
        }
        if (root === 'turns' && a.parts.length === 1) return
        if (root === 'visits') {
          if (!field) problems.push({ pos: a.pos, message: 'Use visits.<scene id>' })
          else if (known.nodes && !known.nodes.includes(field)) problems.push({ pos: a.pos, message: `Unknown scene "${field}"` })
          return
        }
        if (root === 'amount' && a.parts.length === 1) return
        if (root === 'lore') return // lore.count or lore.<category>
        problems.push({ pos: a.pos, message: `Unknown variable "${full}"` })
      }
    }
  }
  visit(r.ast)
  return problems
}
