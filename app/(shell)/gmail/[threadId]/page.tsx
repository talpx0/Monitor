import { permanentRedirect } from "next/navigation"

export default async function Page({ params }: { params: Promise<{ threadId: string }> }) {
  const { threadId } = await params
  permanentRedirect(`/mailport/${encodeURIComponent(threadId)}`)
}
