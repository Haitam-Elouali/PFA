import assert from 'node:assert/strict'

/**
 * A minimal `expect` for `node:test`, backed by `node:assert`. It only covers
 * the matchers the suite uses, so no test-runner dependency is required.
 */
class Expectation {
  constructor(
    private readonly actual: unknown,
    private readonly negated = false,
  ) {}

  get not(): Expectation {
    return new Expectation(this.actual, !this.negated)
  }

  private prefix(): string {
    return `assertion échouée (${this.negated ? 'not ' : ''}`
  }

  toBe(expected: unknown): void {
    if (this.negated) {
      assert.notStrictEqual(this.actual, expected)
      return
    }
    assert.strictEqual(this.actual, expected)
  }

  toEqual(expected: unknown): void {
    if (this.negated) {
      assert.notDeepStrictEqual(this.actual, expected)
      return
    }
    assert.deepStrictEqual(this.actual, expected)
  }

  toBeNull(): void {
    if (this.negated) {
      assert.notStrictEqual(this.actual, null, `${this.prefix()}to be null)`)
      return
    }
    assert.strictEqual(this.actual, null, `${this.prefix()}to be null)`)
  }

  toBeTruthy(): void {
    if (this.negated) {
      assert.ok(!this.actual, `${this.prefix()}to be truthy)`)
      return
    }
    assert.ok(this.actual, `${this.prefix()}to be truthy)`)
  }

  toContain(expected: unknown): void {
    const found =
      typeof this.actual === 'string'
        ? this.actual.includes(String(expected))
        : Array.isArray(this.actual)
          ? this.actual.some((entry) => {
              try {
                assert.deepStrictEqual(entry, expected)
                return true
              } catch {
                return false
              }
            })
          : false
    if (this.negated) {
      assert.ok(!found, `${this.prefix()}to contain)`)
      return
    }
    assert.ok(found, `${this.prefix()}to contain ${String(expected)})`)
  }

  toHaveLength(length: number): void {
    const actual = (this.actual as { length?: number } | null)?.length
    if (this.negated) {
      assert.notStrictEqual(actual, length, `${this.prefix()}to have length)`)
      return
    }
    assert.strictEqual(actual, length, `${this.prefix()}to have length ${length})`)
  }

  toBeGreaterThan(expected: number): void {
    const actual = Number(this.actual)
    if (this.negated) {
      assert.ok(!(actual > expected), `${this.prefix()}to be > ${expected})`)
      return
    }
    assert.ok(actual > expected, `${this.prefix()}${actual} > ${expected})`)
  }

  toBeGreaterThanOrEqual(expected: number): void {
    const actual = Number(this.actual)
    if (this.negated) {
      assert.ok(!(actual >= expected), `${this.prefix()}to be >= ${expected})`)
      return
    }
    assert.ok(actual >= expected, `${this.prefix()}${actual} >= ${expected})`)
  }

  toBeLessThan(expected: number): void {
    const actual = Number(this.actual)
    if (this.negated) {
      assert.ok(!(actual < expected), `${this.prefix()}to be < ${expected})`)
      return
    }
    assert.ok(actual < expected, `${this.prefix()}${actual} < ${expected})`)
  }

  toBeLessThanOrEqual(expected: number): void {
    const actual = Number(this.actual)
    if (this.negated) {
      assert.ok(!(actual <= expected), `${this.prefix()}to be <= ${expected})`)
      return
    }
    assert.ok(actual <= expected, `${this.prefix()}${actual} <= ${expected})`)
  }
}

export function expect(actual: unknown): Expectation {
  return new Expectation(actual)
}
