import type { Metadata } from "next"

import { GmailTestPage } from "@/features/gmail/gmail-test-page"
import { readGmailArchive } from "@/features/gmail/gmail-archive"

export const metadata: Metadata = { title: "Gmail" }
export const dynamic = "force-dynamic"
export const revalidate = 0

export default async function Page() {
  const archive = await readGmailArchive()
  return <GmailTestPage archive={archive} />
}
