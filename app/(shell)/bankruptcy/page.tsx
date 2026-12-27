import type { Metadata } from "next"

import { BankruptcyPage } from "@/features/bankruptcy/bankruptcy-page"

export const metadata: Metadata = { title: "Bankruptcy" }

export default function Page() {
  return <BankruptcyPage />
}
