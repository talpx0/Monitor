import type { Metadata } from "next"
import { notFound } from "next/navigation"

import { MailportMessage } from "@/features/gmail/mailport-message"

export const metadata: Metadata = { title: "Mailport" }

export default async function MailportPage({ params }: { params: Promise<{ threadId: string }> }) {
  const { threadId } = await params
  if (!/^[\w-]+$/.test(threadId)) notFound()
  return <MailportMessage threadId={threadId} />
}
