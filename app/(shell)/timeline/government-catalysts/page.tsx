import type { Metadata } from "next"
import { connection } from "next/server"

import { GovernmentCatalystsPage } from "@/features/government-catalysts/government-catalysts-page"

export const metadata: Metadata = { title: "Government Catalysts" }

export default async function Page() {
  await connection()
  return <GovernmentCatalystsPage />
}
