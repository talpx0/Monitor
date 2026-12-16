"use client"

import { useEffect } from "react"

import { startClock } from "@/lib/clock"

/** Start the app clock after hydration. */
export function AppDataProvider({ children }: { children: React.ReactNode }) {
  useEffect(startClock, [])
  return children
}
