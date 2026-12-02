export type ParseResult =
  | {
      ok: true
      evaluate: (x: number, params: Record<string, number>) => number
      params: string[]
      source: string
    }
  | {
      ok: false
      error: string
      position: number
    }

type Token =
  | { type: 'number'; value: number; position: number }
  | { type: 'name'; value: string; position: number }
  | { type: 'op'; value: string; position: number }
  | { type: 'eof'; value: ''; position: number }

type Node =
  | { type: 'number'; value: number }
  | { type: 'variable'; name: string }
  | { type: 'unary'; op: '-' | '+'; value: Node }
  | { type: 'binary'; op: '+' | '-' | '*' | '/' | '^'; left: Node; right: Node }
  | { type: 'call'; name: string; args: Node[] }

const CONSTANTS: Record<string, number> = {
  pi: Math.PI,
  π: Math.PI,
  e: Math.E,
  tau: Math.PI * 2,
}

const FUNCTIONS: Record<string, { arity: number | 'variadic'; fn: (...args: number[]) => number }> = {
  sin: { arity: 1, fn: Math.sin },
  cos: { arity: 1, fn: Math.cos },
  tan: { arity: 1, fn: Math.tan },
  sec: { arity: 1, fn: (x) => 1 / Math.cos(x) },
  csc: { arity: 1, fn: (x) => 1 / Math.sin(x) },
  cot: { arity: 1, fn: (x) => 1 / Math.tan(x) },
  asin: { arity: 1, fn: Math.asin },
  acos: { arity: 1, fn: Math.acos },
  atan: { arity: 1, fn: Math.atan },
  arcsin: { arity: 1, fn: Math.asin },
  arccos: { arity: 1, fn: Math.acos },
  arctan: { arity: 1, fn: Math.atan },
  sinh: { arity: 1, fn: Math.sinh },
  cosh: { arity: 1, fn: Math.cosh },
  tanh: { arity: 1, fn: Math.tanh },
  asinh: { arity: 1, fn: Math.asinh },
  acosh: { arity: 1, fn: Math.acosh },
  atanh: { arity: 1, fn: Math.atanh },
  ln: { arity: 1, fn: Math.log },
  log: { arity: 1, fn: Math.log10 },
  lg: { arity: 1, fn: Math.log10 },
  log10: { arity: 1, fn: Math.log10 },
  log2: { arity: 1, fn: Math.log2 },
  sqrt: { arity: 1, fn: Math.sqrt },
  cbrt: { arity: 1, fn: Math.cbrt },
  abs: { arity: 1, fn: Math.abs },
  exp: { arity: 1, fn: Math.exp },
  floor: { arity: 1, fn: Math.floor },
  ceil: { arity: 1, fn: Math.ceil },
  round: { arity: 1, fn: Math.round },
  sign: { arity: 1, fn: Math.sign },
  min: { arity: 'variadic', fn: Math.min },
  max: { arity: 'variadic', fn: Math.max },
  atan2: { arity: 2, fn: Math.atan2 },
}

const RESERVED = new Set([
  ...Object.keys(CONSTANTS),
  ...Object.keys(FUNCTIONS),
  'x',
])

export function stripPrefix(input: string): string {
  return input.replace(/^\s*(?:y|f\s*\(\s*x\s*\))\s*=\s*/i, '')
}

function tokenize(source: string): Token[] | { error: string; position: number } {
  const tokens: Token[] = []
  let index = 0
  while (index < source.length) {
    const char = source[index]
    if (/\s/.test(char)) {
      index += 1
      continue
    }
    const rest = source.slice(index)
    const numberMatch = rest.match(/^(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?/)
    if (numberMatch) {
      const raw = numberMatch[0]
      tokens.push({ type: 'number', value: Number(raw), position: index })
      index += raw.length
      continue
    }
    const nameMatch = rest.match(/^[A-Za-zπ][A-Za-z0-9_π]*/)
    if (nameMatch) {
      tokens.push({ type: 'name', value: nameMatch[0], position: index })
      index += nameMatch[0].length
      continue
    }
    if ('+-*/^(),'.includes(char)) {
      tokens.push({ type: 'op', value: char, position: index })
      index += 1
      continue
    }
    return { error: `Unexpected character “${char}”`, position: index }
  }
  tokens.push({ type: 'eof', value: '', position: source.length })
  return tokens
}

class ExpressionParser {
  private index = 0
  readonly params = new Set<string>()

  constructor(
    private readonly tokens: Token[],
    private readonly source: string,
  ) {}

  parse(): Node {
    const node = this.expression()
    if (this.peek().type !== 'eof') {
      throw new ParseError(`Unexpected “${this.peek().value}”`, this.peek().position)
    }
    return node
  }

  private peek(offset = 0): Token {
    return this.tokens[Math.min(this.index + offset, this.tokens.length - 1)]
  }

  private next(): Token {
    return this.tokens[this.index++]
  }

  private matchOp(value: string): boolean {
    const token = this.peek()
    if (token.type === 'op' && token.value === value) {
      this.index += 1
      return true
    }
    return false
  }

  private expectOp(value: string): void {
    if (!this.matchOp(value)) {
      throw new ParseError(`Expected “${value}”`, this.peek().position)
    }
  }

  private expression(): Node {
    let left = this.term()
    while (true) {
      const token = this.peek()
      if (token.type === 'op' && (token.value === '+' || token.value === '-')) {
        this.index += 1
        const right = this.term()
        left = { type: 'binary', op: token.value as '+' | '-', left, right }
      } else {
        break
      }
    }
    return left
  }

  private term(): Node {
    let left = this.unary()
    while (true) {
      const token = this.peek()
      if (token.type === 'op' && (token.value === '*' || token.value === '/')) {
        this.index += 1
        const right = this.unary()
        left = { type: 'binary', op: token.value as '*' | '/', left, right }
      } else if (this.startsPrimary(token)) {
        const right = this.unary()
        left = { type: 'binary', op: '*', left, right }
      } else {
        break
      }
    }
    return left
  }

  private startsPrimary(token: Token): boolean {
    if (token.type === 'number' || token.type === 'name') return true
    return token.type === 'op' && token.value === '('
  }

  private unary(): Node {
    const token = this.peek()
    if (token.type === 'op' && (token.value === '+' || token.value === '-')) {
      this.index += 1
      return { type: 'unary', op: token.value as '+' | '-', value: this.unary() }
    }
    return this.power()
  }

  private power(): Node {
    const left = this.primary()
    if (this.matchOp('^')) {
      const right = this.unary()
      return { type: 'binary', op: '^', left, right }
    }
    return left
  }

  private primary(): Node {
    const token = this.next()
    if (token.type === 'number') {
      return { type: 'number', value: token.value }
    }
    if (token.type === 'op' && token.value === '(') {
      const node = this.expression()
      this.expectOp(')')
      return node
    }
    if (token.type === 'name') {
      const name = token.value
      if (name in FUNCTIONS) {
        const fn = FUNCTIONS[name]
        if (!this.matchOp('(')) {
          throw new ParseError(`Function “${name}” needs parentheses`, token.position)
        }
        const args: Node[] = []
        if (!this.matchOp(')')) {
          do {
            args.push(this.expression())
          } while (this.matchOp(','))
          this.expectOp(')')
        }
        if (fn.arity === 'variadic') {
          if (args.length === 0) throw new ParseError(`Function “${name}” needs an argument`, token.position)
        } else if (args.length !== fn.arity) {
          throw new ParseError(
            `Function “${name}” takes ${fn.arity} argument${fn.arity === 1 ? '' : 's'}`,
            token.position,
          )
        }
        return { type: 'call', name, args }
      }
      if (name in CONSTANTS) {
        return { type: 'number', value: CONSTANTS[name] }
      }
      if (name.length > 1) {
        throw new ParseError(`Unknown name “${name}”`, token.position)
      }
      if (name === 'x') return { type: 'variable', name: 'x' }
      if (!RESERVED.has(name)) {
        this.params.add(name)
        return { type: 'variable', name }
      }
      throw new ParseError(`Unknown name “${name}”`, token.position)
    }
    const value = token.type === 'eof' ? 'end of expression' : token.value
    throw new ParseError(`Unexpected “${value}”`, token.position)
  }
}

class ParseError extends Error {
  constructor(
    message: string,
    readonly position: number,
  ) {
    super(message)
  }
}

function evaluateNode(node: Node, x: number, params: Record<string, number>): number {
  switch (node.type) {
    case 'number':
      return node.value
    case 'variable':
      return node.name === 'x' ? x : (params[node.name] ?? 1)
    case 'unary': {
      const value = evaluateNode(node.value, x, params)
      return node.op === '-' ? -value : value
    }
    case 'binary': {
      const left = evaluateNode(node.left, x, params)
      const right = evaluateNode(node.right, x, params)
      switch (node.op) {
        case '+':
          return left + right
        case '-':
          return left - right
        case '*':
          return left * right
        case '/':
          return left / right
        case '^':
          return Math.pow(left, right)
      }
      return Number.NaN
    }
    case 'call': {
      const args = node.args.map((arg) => evaluateNode(arg, x, params))
      return FUNCTIONS[node.name].fn(...args)
    }
  }
}

export function compileExpression(rawInput: string): ParseResult {
  const source = stripPrefix(rawInput).trim()
  if (!source) {
    return { ok: false, error: 'Enter an expression', position: 0 }
  }
  const tokens = tokenize(source)
  if (!Array.isArray(tokens)) return { ok: false, ...tokens }
  try {
    const parser = new ExpressionParser(tokens, source)
    const ast = parser.parse()
    return {
      ok: true,
      source,
      params: [...parser.params].sort(),
      evaluate: (x, params) => evaluateNode(ast, x, params),
    }
  } catch (error) {
    if (error instanceof ParseError) {
      return { ok: false, error: error.message, position: error.position }
    }
    return {
      ok: false,
      error: error instanceof Error ? error.message : 'Could not parse the expression',
      position: 0,
    }
  }
}
