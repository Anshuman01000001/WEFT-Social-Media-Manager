import { it, expect } from 'vitest'
import { appPassword, errorMessage } from '../delivery'

it('removes the spaces Google puts in an App Password', () => {
  expect(appPassword('abcd efgh ijkl mnop')).toBe('abcdefghijklmnop')
  expect(appPassword('abcdefghijklmnop')).toBe('abcdefghijklmnop')
  expect(appPassword('  abcd efgh\tijkl\nmnop  ')).toBe('abcdefghijklmnop')
})

it('keeps the whole error, so a wrong password can be told from a missing one', () => {
  expect(errorMessage(new Error('535-5.7.8 Username and Password not accepted'))).toBe(
    '535-5.7.8 Username and Password not accepted',
  )
  expect(errorMessage('a plain string')).toBe('a plain string')
})

it('caps a very long error so one row cannot hold a whole stack trace', () => {
  expect(errorMessage(new Error('x'.repeat(500))).length).toBe(200)
})
