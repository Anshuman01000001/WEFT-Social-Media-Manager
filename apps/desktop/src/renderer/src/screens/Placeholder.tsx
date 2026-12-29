import type { JSX } from 'react'
import { useText } from '../app/timeFormat'

/** Stands in for a screen until its own ticket builds it. */
export function Placeholder({ title }: { title: string }): JSX.Element {
  const t = useText()
  return (
    <section className="mx-auto max-w-3xl">
      <h1 className="text-2xl font-semibold">{title}</h1>
      <p className="text-muted-foreground mt-2">
        {t('This screen is not built yet.', 'Esta tela ainda não foi construída.')}
      </p>
    </section>
  )
}
