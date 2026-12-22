/**
 * Light or dark, following the operating system, live.
 *
 * Puts the `dark` class on the root element when the system is in dark mode,
 * and keeps it in step if the setting changes while the app is open. KAN-20
 * will add a manual light / dark / system choice on top: it calls the
 * returned function to stop following the system.
 */
export function followSystemTheme(
  matchMedia: (query: string) => MediaQueryList = (query) => window.matchMedia(query),
  root: HTMLElement = document.documentElement,
): () => void {
  const query = matchMedia('(prefers-color-scheme: dark)')
  const apply = (dark: boolean): void => {
    root.classList.toggle('dark', dark)
  }
  const onChange = (event: { matches: boolean }): void => apply(event.matches)

  apply(query.matches)
  query.addEventListener('change', onChange)
  return () => query.removeEventListener('change', onChange)
}
