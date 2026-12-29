import { it, expect } from 'vitest'
import { connectionText } from './connectionText'

const reasons = ['sync-failed', 'needs-setup', 'load-failed', 'desktop-failed'] as const

const english = (e: string) => e
const portuguese = (_e: string, p: string) => p

it('gives every reason its own English message', () => {
  const messages = reasons.map((reason) => connectionText(reason, english))
  expect(new Set(messages).size).toBe(reasons.length)
  expect(messages.every((message) => message.length > 0)).toBe(true)
  expect(connectionText('needs-setup', english)).toBe('Connect to the Worker to continue.')
  expect(connectionText('sync-failed', english)).toBe('Unable to sync. Retrying automatically.')
})

it('gives every reason its own Portuguese message', () => {
  const messages = reasons.map((reason) => connectionText(reason, portuguese))
  expect(new Set(messages).size).toBe(reasons.length)
  expect(messages.every((message) => message.length > 0)).toBe(true)
  // Not English left behind by accident.
  expect(messages.every((message) => !/^[A-Za-z ,.']+$/.test(message))).toBe(true)
})
