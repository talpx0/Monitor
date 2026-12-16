import type { Metadata } from "next"
import { Suspense } from "react"

import { AnalyticsPage } from "@/features/analytics/analytics-page"

export const metadata: Metadata = { title: "U.S. Rates & Liquidity" }

export default function Page() {
  return (
    <Suspense>
      <AnalyticsPage />
    </Suspense>
  )
}
