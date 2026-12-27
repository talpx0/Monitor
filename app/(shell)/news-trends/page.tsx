import type { Metadata } from "next"

import { NewsTrendsPage } from "@/features/news-trends/news-trends-page"

export const metadata: Metadata = { title: "News Trends" }

export default function Page() {
  return <NewsTrendsPage />
}
