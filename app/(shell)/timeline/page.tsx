import type { Metadata } from "next"
import { connection } from "next/server"

import { MarketTimeline } from "@/features/market-timeline/market-timeline"
import { loadMarketTimelineData } from "@/features/market-timeline/data"

export const metadata: Metadata = { title: "Timeline" }

export default async function Page() {
  // Fetch per request so the timeline reads the latest GitHub JSON.
  await connection()
  const data = await loadMarketTimelineData()
  return <MarketTimeline data={data} />
}
