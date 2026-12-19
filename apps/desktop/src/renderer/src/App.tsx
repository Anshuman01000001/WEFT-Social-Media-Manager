import type { JSX } from 'react'

/**
 * A placeholder screen.
 *
 * The real screens arrive with the worker's API. This one exists so the
 * scaffold boots, and so there is something on screen that proves the
 * renderer build works.
 */
export function App(): JSX.Element {
  return (
    <main className="app">
      <h1>WEFT</h1>
      <p>The foundation is in place. The screens are not built yet.</p>
    </main>
  )
}
