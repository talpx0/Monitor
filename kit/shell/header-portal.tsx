"use client"

import { useEffect, useState } from "react"
import { createPortal } from "react-dom"

export function HeaderPortal({ children }: { children: React.ReactNode }) {
  const [target, setTarget] = useState<HTMLElement | null>(null)

  useEffect(() => {
    setTarget(document.getElementById("app-header-slot"))
  }, [])

  return target ? createPortal(children, target) : null
}
