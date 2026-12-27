import { describe, expect, it } from 'vitest'
import type { WeftApi } from '../../../preload/index.d'
import { createStateSource } from './chooseSource'

function weftWith(stateSource: 'sample' | 'cloud'): WeftApi {
  return {
    platform: 'linux',
    state: { config: async () => ({ stateSource }) } as WeftApi['state'],
  }
}

describe('createStateSource - picking the source the app was started with', () => {
  it('uses sample data when the main process says sample', async () => {
    expect((await createStateSource(weftWith('sample'))).kind).toBe('sample')
  })

  it('uses the cloud bridge when the main process says cloud', async () => {
    expect((await createStateSource(weftWith('cloud'))).kind).toBe('cloud')
  })

  it('uses sample data outside Electron (a plain browser or a test)', async () => {
    expect((await createStateSource(undefined)).kind).toBe('sample')
  })
})
