import type { Metadata } from "next"
import { SecFilingsPage } from "@/features/sec-filings/sec-filings-page"

export const metadata: Metadata = { title: "SEC Filings" }

export default function Page() {
  return <SecFilingsPage />
}
