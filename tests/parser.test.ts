import { describe, expect, it } from 'vitest'
import { compileExpression, stripPrefix } from '../src/engine/graph/parser'

function evaluate(input: string, x = 0, params: Record<string, number> = {}): number {
  const result = compileExpression(input)
  if (!result.ok) throw new Error(result.error)
  return result.evaluate(x, params)
}

describe('stripPrefix', () => {
  it('removes y= and f(x)= prefixes', () => {
    expect(stripPrefix('y = x^2')).toBe('x^2')
    expect(stripPrefix('f(x) = sin(x)')).toBe('sin(x)')
    expect(stripPrefix('f ( x ) = 2x')).toBe('2x')
    expect(stripPrefix('x + 1')).toBe('x + 1')
  })
})

describe('compileExpression', () => {
  it('evaluates arithmetic with correct precedence', () => {
    expect(evaluate('2 + 3 * 4')).toBe(14)
    expect(evaluate('(2 + 3) * 4')).toBe(20)
    expect(evaluate('2^3^2')).toBe(512)
    expect(evaluate('-x^2', 3)).toBe(-9)
    expect(evaluate('2 * -3')).toBe(-6)
    expect(evaluate('10 / 4')).toBe(2.5)
  })

  it('supports implicit multiplication', () => {
    expect(evaluate('2x', 4)).toBe(8)
    expect(evaluate('2(x + 1)', 3)).toBe(8)
    expect(evaluate('(x + 1)(x - 1)', 3)).toBe(8)
    expect(evaluate('3sin(0) + 1')).toBe(1)
  })

  it('supports constants and functions', () => {
    expect(evaluate('pi')).toBeCloseTo(Math.PI)
    expect(evaluate('π')).toBeCloseTo(Math.PI)
    expect(evaluate('tau')).toBeCloseTo(Math.PI * 2)
    expect(evaluate('e')).toBeCloseTo(Math.E)
    expect(evaluate('sin(pi / 2)')).toBeCloseTo(1)
    expect(evaluate('cos(0)')).toBeCloseTo(1)
    expect(evaluate('log(100)')).toBeCloseTo(2)
    expect(evaluate('ln(e)')).toBeCloseTo(1)
    expect(evaluate('sqrt(16)')).toBe(4)
    expect(evaluate('abs(-5)')).toBe(5)
    expect(evaluate('max(1, 4, 2)')).toBe(4)
    expect(evaluate('min(1, 4, 2)')).toBe(1)
    expect(evaluate('atan2(1, 1)')).toBeCloseTo(Math.PI / 4)
  })

  it('exposes parameters as sorted names', () => {
    const result = compileExpression('a x + b + k sin(x)')
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.params).toEqual(['a', 'b', 'k'])
    expect(result.evaluate(2, { a: 3, b: 1, k: 0 })).toBe(7)
  })

  it('treats unknown parameters as 1 when not supplied', () => {
    expect(evaluate('a', 0)).toBe(1)
  })

  it('reports errors instead of throwing', () => {
    for (const input of ['', '   ', 'sin(', 'x +', '2 + * 3', 'unknownname', 'sin', 'sin(1, 2)']) {
      const result = compileExpression(input)
      expect(result.ok, input).toBe(false)
    }
  })

  it('reports unbalanced parentheses with a position', () => {
    const result = compileExpression('(x + 1')
    expect(result.ok).toBe(false)
    if (result.ok) return
    expect(result.position).toBeGreaterThanOrEqual(0)
  })

  it('accepts scientific notation', () => {
    expect(evaluate('1e3')).toBe(1000)
    expect(evaluate('2.5e-1')).toBe(0.25)
  })
})
