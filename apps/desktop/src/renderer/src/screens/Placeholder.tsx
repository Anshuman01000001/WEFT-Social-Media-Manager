import type { JSX } from 'react'

/** Stands in for a screen until its own ticket builds it. */
export function Placeholder({ title }: { title: string }): JSX.Element {
  return (
    <section className="mx-auto max-w-3xl">
      <h1 className="text-2xl font-semibold">{title}</h1>
      <p className="text-muted-foreground mt-2">This screen is not built yet.</p>
    </section>
  )
}
