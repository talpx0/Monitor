import type { Metadata } from "next"
import { Suspense } from "react"

import { MacroEventsPage } from "@/features/macro-events/macro-events-page"

export const metadata: Metadata = { title: "Macro Events" }

export default function Page() {
  return (
    <Suspense>
      <MacroEventsPage />
    </Suspense>
  )
}
