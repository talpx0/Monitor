"use client"

import { useEffect, useState } from "react"
import { createPortal } from "react-dom"

export function HeaderPortal({
  children,
  targetId = "app-header-slot",
}: {
  children: React.ReactNode
  targetId?: string
}) {
  const [target, setTarget] = useState<HTMLElement | null>(null)

  useEffect(() => {
    setTarget(document.getElementById(targetId))
  }, [targetId])

  return target ? createPortal(children, target) : null
}
