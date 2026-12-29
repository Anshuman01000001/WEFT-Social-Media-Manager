import { it, expect } from 'vitest'
import { rejectionText } from './rejectionText'

const codes = ['workflow-conflict', 'step-unavailable', 'invalid-draft', 'invalid-request'] as const

const english = (e: string) => e
const portuguese = (_e: string, p: string) => p

it('gives every rejection code its own English message', () => {
  const messages = codes.map((code) => rejectionText(code, 'fallback', english))
  expect(new Set(messages).size).toBe(codes.length)
  expect(messages.every((message) => message.length > 0)).toBe(true)
})

it('gives every rejection code its own Portuguese message, not the English one', () => {
  const englishMessages = codes.map((code) => rejectionText(code, 'fallback', english))
  const portugueseMessages = codes.map((code) => rejectionText(code, 'fallback', portuguese))
  expect(new Set(portugueseMessages).size).toBe(codes.length)
  expect(portugueseMessages.every((message) => message.length > 0)).toBe(true)
  // Not the English sentence by accident.
  expect(portugueseMessages.every((message) => !englishMessages.includes(message))).toBe(true)
})

it('falls back to the message as it arrived when there is no code', () => {
  expect(rejectionText(undefined, 'The Worker said this.', english)).toBe('The Worker said this.')
})
