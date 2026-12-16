import type { Metadata } from "next"

import { MarketSessions } from "@/features/market-sessions/market-sessions"

export const metadata: Metadata = { title: "Market Sessions" }

export default function Page() {
  return <MarketSessions />
}
