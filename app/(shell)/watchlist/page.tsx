import type { Metadata } from "next"

import { WatchlistPage } from "@/features/watchlist/watchlist-page"

export const metadata: Metadata = { title: "Watchlist" }

export default function Page() {
  return <WatchlistPage />
}
