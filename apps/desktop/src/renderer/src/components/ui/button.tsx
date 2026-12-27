import { Slot } from '@radix-ui/react-slot'
import type { ComponentProps, JSX } from 'react'
import { cn } from '../../lib/utils'
import { buttonVariants, type ButtonVariantProps } from './button-variants'

/** shadcn/ui button. */
export function Button({
  className,
  variant,
  size,
  asChild = false,
  ...props
}: ComponentProps<'button'> & ButtonVariantProps & { asChild?: boolean }): JSX.Element {
  const Comp = asChild ? Slot : 'button'
  return (
    <Comp
      data-slot="button"
      className={cn(buttonVariants({ variant, size, className }))}
      {...props}
    />
  )
}
