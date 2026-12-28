import { it, expect } from 'vitest'
import { appPassword, errorMessage, transportOptions } from '../delivery'
import type { Env } from '../env'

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

it('reaches Gmail over STARTTLS, because the runtime refuses implicit TLS', () => {
  const env = { SMTP_USER: 'from@example.com', SMTP_APP_PASSWORD: 'abcd efgh ijkl mnop' } as Env
  const options = transportOptions(env)
  expect(options.port).toBe(587)
  expect(options.secure).toBe(false)
  expect(options.requireTLS).toBe(true)
  expect(options.auth).toEqual({ user: 'from@example.com', pass: 'abcdefghijklmnop' })
})

it('logs the SMTP conversation for a test mail, and for whatever SMTP_DEBUG asks for', () => {
  const env = { SMTP_USER: 'from@example.com', SMTP_APP_PASSWORD: 'k' } as Env
  expect(transportOptions(env, 'test').logger).toBe(true)
  expect(transportOptions(env, 'step_overdue').logger).toBe(false)
  expect(transportOptions({ ...env, SMTP_DEBUG: '1' }, 'step_overdue').logger).toBe(true)
})
