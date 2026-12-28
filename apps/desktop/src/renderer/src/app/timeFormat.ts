import { create } from 'zustand'
import { persist } from 'zustand/middleware'

export type TimeFormat = '12' | '24'
interface Display {
  theme: 'light' | 'dark' | 'system'
  format: TimeFormat
  zone: string
  language: 'en' | 'pt'
  order: 'MDY' | 'DMY' | 'YMD'
  toggle: () => void
}
export const useTimeFormat = create<Display>()(
  persist(
    (set) => ({
      theme: 'system',
      format: '24',
      zone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      language: 'en',
      order: 'DMY',
      toggle: () => set(({ format }) => ({ format: format === '24' ? '12' : '24' })),
    }),
    { name: 'weft-time' },
  ),
)
export function useText() {
  const pt = useTimeFormat((s) => s.language === 'pt')
  return (english: string, portuguese: string) => (pt ? portuguese : english)
}
// The Live screen redraws every second. Reuse the formatter until a preference changes.
let clockFormatter: Intl.DateTimeFormat | undefined
let previousKey = ''
export function clockTime(ms: number, format: TimeFormat = '24'): string {
  const { zone, language } = useTimeFormat.getState()
  const key = zone + language + format
  if (previousKey !== key || !clockFormatter) {
    previousKey = key
    clockFormatter = new Intl.DateTimeFormat(language === 'en' ? 'en-US' : 'pt-BR', {
      timeZone: zone,
      hour: format === '12' ? 'numeric' : '2-digit',
      minute: '2-digit',
      hourCycle: format === '12' ? 'h12' : 'h23',
    })
  }
  return clockFormatter.format(ms)
}
export function displayDate(ms: number, order = useTimeFormat.getState().order) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: useTimeFormat.getState().zone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(ms)
  const values = Object.fromEntries(parts.map((p) => [p.type[0]?.toUpperCase(), p.value]))
  return [...order].map((k) => values[k]).join(order === 'YMD' ? '-' : '/')
}
export function useClockTime() {
  const { format } = useTimeFormat()
  return (ms: number) => clockTime(ms, format)
}
