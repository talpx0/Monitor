import type { Metadata } from "next"

import { NewsFeedPage } from "@/features/news-feed/news-feed-page"

export const metadata: Metadata = { title: "News Feed" }

export default function Page() {
  return <NewsFeedPage />
}
