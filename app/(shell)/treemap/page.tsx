import type { Metadata } from "next"

import { WatchlistTreemap } from "@/features/watchlist/watchlist-treemap"

export const metadata: Metadata = { title: "Treemap" }

export default function Page() {
  return <WatchlistTreemap />
}
