import { NextResponse } from "next/server"

type GmailMessage = { payload?: { headers?: Array<{ name?: string; value?: string }> } }
type GmailThread = { messages?: GmailMessage[] }
type GmailThreadList = { threads?: Array<{ id?: string }> }

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

export async function GET(request: Request) {
  const clientId = process.env.GMAIL_CLIENT_ID
  const clientSecret = process.env.GMAIL_CLIENT_SECRET
  const refreshToken = process.env.GMAIL_REFRESH_TOKEN
  if (!clientId || !clientSecret || !refreshToken) {
    return NextResponse.json({ error: "Gmail access is not configured on the server." }, { status: 503 })
  }

  try {
    const tokenResponse = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ client_id: clientId, client_secret: clientSecret, refresh_token: refreshToken, grant_type: "refresh_token" }),
      cache: "no-store",
    })
    if (!tokenResponse.ok) return NextResponse.json({ error: "Gmail authorization failed." }, { status: 502 })
    const token = await tokenResponse.json() as { access_token?: string }
    if (!token.access_token) return NextResponse.json({ error: "Gmail did not return an access token." }, { status: 502 })

    const headers = { Authorization: `Bearer ${token.access_token}` }
    const listResponse = await fetch("https://gmail.googleapis.com/gmail/v1/users/me/threads?maxResults=50", { headers, cache: "no-store" })
    if (!listResponse.ok) return NextResponse.json({ error: "Unable to list Gmail threads." }, { status: 502 })
    const list = await listResponse.json() as GmailThreadList
    const threadIds = [...new Set((list.threads ?? []).map((thread) => thread.id).filter((id): id is string => Boolean(id)))]
    const messages = await Promise.all(threadIds.map(async (threadId) => {
      const response = await fetch(`https://gmail.googleapis.com/gmail/v1/users/me/threads/${encodeURIComponent(threadId)}?format=metadata&metadataHeaders=Subject`, { headers, cache: "no-store" })
      if (!response.ok) return null
      const thread = await response.json() as GmailThread
      const latest = thread.messages?.at(-1)
      const subject = latest?.payload?.headers?.find((header) => header.name?.toLowerCase() === "subject")?.value?.trim() || "(No subject)"
      return { threadId, subject }
    }))
    return NextResponse.json({ messages: messages.filter((message): message is NonNullable<typeof message> => Boolean(message)) }, { headers: { "Cache-Control": "no-store" } })
  } catch {
    return NextResponse.json({ error: "Unable to load Gmail previews." }, { status: 502 })
  }
}
