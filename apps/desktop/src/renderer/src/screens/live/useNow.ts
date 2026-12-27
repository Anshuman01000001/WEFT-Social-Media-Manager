import { clockFromConfig, type ClockConfig } from '@weft/shared'
import { useEffect, useMemo, useState } from 'react'

/**
 * The current time on the worker's clock, refreshed twice a second. In demo
 * mode `config` is the scaled clock, so countdowns run as fast as the worker.
 */
export function useNow(config: ClockConfig | undefined, intervalMs = 500): number {
  const scale = config?.scale ?? 1
  const origin = config?.origin ?? 0
  const clock = useMemo(() => clockFromConfig({ scale, origin }), [scale, origin])
  const [now, setNow] = useState(() => clock.now())

  useEffect(() => {
    const id = setInterval(() => setNow(clock.now()), intervalMs)
    return () => clearInterval(id)
  }, [clock, intervalMs])

  return now
}
