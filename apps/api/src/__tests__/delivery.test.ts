import { it, expect } from 'vitest'
import { errorMessage } from '../delivery'

it('keeps the whole error, so one failure can be told from another', () => {
  expect(errorMessage(new Error('Gmail refused the message: 400 Invalid recipient'))).toBe(
    'Gmail refused the message: 400 Invalid recipient',
  )
  expect(errorMessage('a plain string')).toBe('a plain string')
})

it('caps a very long error so one row cannot hold a whole stack trace', () => {
  expect(errorMessage(new Error('x'.repeat(500))).length).toBe(200)
})
