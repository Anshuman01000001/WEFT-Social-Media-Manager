import type { WeftApi } from '../../../preload/index.d'
import { createCloudSource } from './cloudSource'
import { createSampleSource } from './sampleSource'
import type { StateSource } from './source'

/**
 * The source the app was started with. The main process decides
 * (WEFT_STATE_SOURCE, always `cloud` when packaged); outside Electron, in a
 * plain browser or a test, there is no bridge, so sample data it is.
 */
export async function createStateSource(weft: WeftApi | undefined): Promise<StateSource> {
  if (!weft) return createSampleSource()
  const { stateSource } = await weft.state.config()
  return stateSource === 'cloud' ? createCloudSource(weft.state) : createSampleSource()
}
