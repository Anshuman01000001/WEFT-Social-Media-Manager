import { it, expect, vi } from 'vitest'
import { connectionSource } from './connectionSource'

const saved = { origin: 'https://saved.example.com', key: 'saved-key' }

it('prefers a complete environment pair and pins it', () => {
  const source = connectionSource(
    { WEFT_API_URL: 'https://weft-worker.example.workers.dev', WEFT_API_KEY: 'env-key' },
    () => saved,
    false,
  )
  expect(source.pinned).toBe(true)
  expect(source.pair?.origin).toBe('https://weft-worker.example.workers.dev')
  expect(source.pair?.key).toBe('env-key')
})

it('never reads the saved connection while the environment pins one', () => {
  const read = vi.fn(() => saved)
  connectionSource({ WEFT_API_URL: 'https://a.example', WEFT_API_KEY: 'k' }, read, false)
  expect(read).not.toHaveBeenCalled()
})

it('uses the saved connection when the environment says nothing', () => {
  const source = connectionSource({}, () => saved, false)
  expect(source.pinned).toBe(false)
  expect(source.pair?.origin).toBe('https://saved.example.com')
})

it('ignores a half-complete environment pair', () => {
  const source = connectionSource({ WEFT_API_URL: 'https://a.example' }, () => saved, false)
  expect(source.pinned).toBe(false)
  expect(source.pair?.origin).toBe('https://saved.example.com')
})

it('rejects a plain http environment pair that is not loopback', () => {
  const source = connectionSource(
    { WEFT_API_URL: 'http://example.org', WEFT_API_KEY: 'k' },
    () => null,
    false,
  )
  expect(source.pair).toBeNull()
  expect(source.pinned).toBe(false)
})

it('does not pin an environment pair it cannot use, so the app stays connectable', () => {
  const source = connectionSource(
    { WEFT_API_URL: 'http://example.org', WEFT_API_KEY: 'k' },
    () => saved,
    false,
  )
  expect(source.pinned).toBe(false)
  expect(source.pair?.origin).toBe('https://saved.example.com')
})

it('allows plain http on loopback in development', () => {
  const source = connectionSource(
    { WEFT_API_URL: 'http://127.0.0.1:8787', WEFT_API_KEY: 'k' },
    () => null,
    false,
  )
  expect(source.pair?.origin).toBe('http://127.0.0.1:8787')
})

it('requires https once the app is packaged', () => {
  const source = connectionSource(
    { WEFT_API_URL: 'http://127.0.0.1:8787', WEFT_API_KEY: 'k' },
    () => null,
    true,
  )
  expect(source.pair).toBeNull()
})

it('has no connection when there is neither an environment nor a saved one', () => {
  const source = connectionSource({}, () => null, false)
  expect(source.pair).toBeNull()
  expect(source.pinned).toBe(false)
})

it('drops a saved connection the rules would not allow', () => {
  const source = connectionSource({}, () => ({ origin: 'http://example.org', key: 'k' }), false)
  expect(source.pair).toBeNull()
})
