import { describe, expect, it } from 'vitest'
import { initials } from '../src/lib/avatar'

describe('initials', () => {
  it.each([
    ['jonas', 'J'],
    ['Marie Curie', 'MC'],
    ['  anne  de la tour ', 'AT'],
    ['e\u0301lodie', 'É'],
    ['😀 bob', '😀B'],
    ['', ''],
  ])('%j → %j', (name, expected) => {
    expect(initials(name)).toBe(expected)
  })
})
