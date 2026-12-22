import { describe, expect, it } from 'vitest'
import { stateSourceKind } from './stateSourceKind'

describe('stateSourceKind - where the app gets its data', () => {
  it('uses sample data in development by default', () => {
    expect(stateSourceKind({}, false)).toBe('sample')
  })

  it('follows WEFT_STATE_SOURCE in development', () => {
    expect(stateSourceKind({ WEFT_STATE_SOURCE: 'cloud' }, false)).toBe('cloud')
    expect(stateSourceKind({ WEFT_STATE_SOURCE: ' Sample ' }, false)).toBe('sample')
  })

  it('is always cloud in a packaged app, whatever the setting says', () => {
    expect(stateSourceKind({}, true)).toBe('cloud')
    expect(stateSourceKind({ WEFT_STATE_SOURCE: 'sample' }, true)).toBe('cloud')
  })

  it('refuses an unknown value with a clear message', () => {
    expect(() => stateSourceKind({ WEFT_STATE_SOURCE: 'local' }, false)).toThrow(
      /WEFT_STATE_SOURCE must be "sample" or "cloud"/,
    )
  })
})
