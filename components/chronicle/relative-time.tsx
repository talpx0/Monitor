"use client"

import { useEffect, useState } from "react"

type RelativeTimeProps = {
  value: number | string | Date
  className?: string
  announce?: boolean
}

/** Compact, live-updating relative time shared across Chronicle pages. */
export function RelativeTime({ value, className, announce = false }: RelativeTimeProps) {
  const [now, setNow] = useState(() => Date.now())
  const timestamp = value instanceof Date ? value.getTime() : typeof value === "number" ? value : Date.parse(value)

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1_000)
    return () => window.clearInterval(timer)
  }, [])

  const text = Number.isFinite(timestamp) ? formatRelativeTime(timestamp, now) : "Time unavailable"
  return <span className={className} aria-live={announce ? "polite" : undefined}>{text}</span>
}

function formatRelativeTime(timestamp: number, now: number) {
  const seconds = Math.max(0, Math.floor((now - timestamp) / 1_000))
  if (seconds < 60) return `${seconds}s ago`
  if (seconds < 3_600) return `${Math.floor(seconds / 60)}m ago`
  if (seconds < 86_400) return `${Math.floor(seconds / 3_600)}h ago`
  if (seconds < 604_800) return `${Math.floor(seconds / 86_400)}d ago`
  if (seconds < 2_592_000) return `${Math.floor(seconds / 604_800)}w ago`
  if (seconds < 31_536_000) return `${Math.floor(seconds / 2_592_000)}mo ago`
  return `${Math.floor(seconds / 31_536_000)}y ago`
}
