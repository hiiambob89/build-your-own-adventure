/**
 * Formula language. Tickets F-01 (tokenizer + parser), F-02 (evaluator), F-03 (variables).
 *
 * NEVER use eval / new Function. Adventures are shared files; a formula must not be able to run code.
 *
 * GRAMMAR (Pratt parser, precedence low → high)
 *   expr     := ternary
 *   ternary  := or ( '?' expr ':' expr )?
 *   or       := and ( '||' and )*
 *   and      := cmp ( '&&' cmp )*
 *   cmp      := add ( ('<'|'<='|'=='|'!='|'>='|'>') add )?
 *   add      := mul ( ('+'|'-') mul )*
 *   mul      := unary ( ('*'|'/'|'%') unary )*
 *   unary    := ('-'|'!') unary | call
 *   call     := primary ( '(' args ')' )?          -- only for function names
 *   primary  := NUMBER | path | '(' expr ')'
 *   path     := IDENT ( '.' (IDENT | '-' allowed inside segment) )*   e.g. initiator.STR, game.alarm-level,
 *               actors.sum(STR) is parsed as call on path 'actors.sum' with arg path 'STR'
 *
 * VALUES: numbers only. Booleans are 1/0. Division by zero → 0 (and a warning in validation if literal).
 * Final results used as amounts/chances are truncated toward zero by the caller.
 *
 * FUNCTIONS: min(a,b,...), max(a,b,...), floor(x), ceil(x), round(x), abs(x), clamp(x,lo,hi), rand(a,b) (run RNG)
 * AGGREGATES: actors.sum(STAT) actors.avg(STAT) actors.max(STAT) actors.min(STAT), same for group.* and party.*
 *
 * VARIABLES (F-03) — first path segment:
 *   initiator, acting, self, source, <bindingName>  → character: .<statId> (effective) | .hp | .maxHp | .<tagId>
 *     (tag value, 0 if absent) | .alive (1/0) | .items.<itemId> (qty)
 *     Bindings with several characters use the first.
 *   game.<tagId>, node.<tagId> (current node), encounter.enemies.<enemyId> (count), encounter.enemies (total)
 *   actors.count, group.count, group.alive, party.count, party.alive
 *   amount (only inside reaction modifyAmount formulas)
 * Lookup order for a bare segment: reserved roots above, then binding names. Unknown → validation error
 * ("Unknown variable 'foo' at 12"); at runtime unknown → 0 + warning log.
 */

export type Ast =
  | { kind: 'num'; value: number }
  | { kind: 'path'; parts: string[]; pos: number }
  | { kind: 'unary'; op: '-' | '!'; arg: Ast }
  | { kind: 'binary'; op: string; left: Ast; right: Ast }
  | { kind: 'ternary'; cond: Ast; then: Ast; else: Ast }
  | { kind: 'call'; callee: string[]; args: Ast[]; pos: number }

export type ParseResult = { ok: true; ast: Ast } | { ok: false; error: string; pos: number }

/** Parse a formula string. Cache results by string (Map) — formulas are re-evaluated often. */
export function parseFormula(_src: string): ParseResult {
  throw new Error('Not implemented yet (ticket F-01)')
}

/** Variable resolver supplied by the engine (F-03) so the evaluator stays independent of RunState. */
export interface FormulaEnv {
  variable(parts: string[]): number | undefined // undefined = unknown variable
  aggregate(root: string, fn: 'sum' | 'avg' | 'max' | 'min', statId: string): number | undefined
  rand(min: number, max: number): number
  warn(message: string): void
}

export function evaluateAst(_ast: Ast, _env: FormulaEnv): number {
  throw new Error('Not implemented yet (ticket F-02)')
}

/** For the editor: list unknown variables / bad function names given the adventure's known names. */
export function checkFormula(
  _src: string,
  _known: { stats: string[]; tags: string[]; items: string[]; enemies: string[]; bindings: string[] },
): { pos: number; message: string }[] {
  throw new Error('Not implemented yet (ticket F-03)')
}
