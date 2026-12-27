import type { HTMLAttributes } from "react"

import { cn } from "cn"

/** Native scroll container with the shared, theme-aware thin panel scrollbar. */
export function PanelScrollArea({
  className,
  ...props
}: HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn("panel-scroll-area min-h-0 overflow-y-auto", className)}
      {...props}
    />
  )
}
