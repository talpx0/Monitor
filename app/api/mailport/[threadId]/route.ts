import { NextResponse } from "next/server"

type GmailPart = {
  mimeType?: string
  body?: { data?: string }
  parts?: GmailPart[]
}

type GmailThread = { messages?: Array<{ payload?: GmailPart }> }

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

export async function GET(_request: Request, { params }: { params: Promise<{ threadId: string }> }) {
  const { threadId } = await params
  if (!/^[\w-]+$/.test(threadId)) return NextResponse.json({ error: "Invalid Gmail thread ID." }, { status: 400 })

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

    const gmailResponse = await fetch(`https://gmail.googleapis.com/gmail/v1/users/me/threads/${encodeURIComponent(threadId)}?format=full`, {
      headers: { Authorization: `Bearer ${token.access_token}` },
      cache: "no-store",
    })
    if (!gmailResponse.ok) return NextResponse.json({ error: "Unable to load this Gmail thread." }, { status: gmailResponse.status === 404 ? 404 : 502 })

    const thread = await gmailResponse.json() as GmailThread
    const rawHtml = thread.messages?.map((message) => findHtml(message.payload)).find(Boolean)
    if (!rawHtml) return NextResponse.json({ error: "This email has no HTML body." }, { status: 404 })

    const html = await inlineGovDeliveryImages(rawHtml)
    return NextResponse.json({ html }, { headers: { "Cache-Control": "no-store" } })
  } catch {
    return NextResponse.json({ error: "Unable to fetch this Gmail thread." }, { status: 502 })
  }
}

async function inlineGovDeliveryImages(html: string) {
  const sources = [...html.matchAll(/<img\b[^>]*?\bsrc=(['"])(.*?)\1/gi)]
    .map((match) => match[2].replaceAll("&amp;", "&"))
    .filter((src, index, all) => all.indexOf(src) === index)
    .slice(0, 32)
  const replacements = await Promise.all(sources.map(async (source) => {
    try {
      const url = new URL(source)
      if (url.protocol !== "https:" || !(url.hostname === "govdelivery.com" || url.hostname.endsWith(".govdelivery.com"))) return [source, ""] as const
      const response = await fetch(url, { cache: "no-store", redirect: "error", signal: AbortSignal.timeout(10_000) })
      const contentType = response.headers.get("content-type")?.split(";")[0].trim().toLowerCase() ?? ""
      if (!response.ok || !["image/png", "image/jpeg", "image/gif", "image/webp"].includes(contentType)) return [source, ""] as const
      const declaredLength = Number(response.headers.get("content-length") ?? 0)
      if (declaredLength > 2_000_000) return [source, ""] as const
      const bytes = new Uint8Array(await response.arrayBuffer())
      if (bytes.length > 2_000_000) return [source, ""] as const
      return [source, `data:${contentType};base64,${Buffer.from(bytes).toString("base64")}`] as const
    } catch {
      return [source, ""] as const
    }
  }))

  let result = html
  for (const [source, dataUrl] of replacements) {
    if (dataUrl) result = result.replaceAll(source, dataUrl)
  }
  return result
}

function findHtml(part: GmailPart | undefined): string | undefined {
  if (!part) return undefined
  if (part.mimeType === "text/html" && part.body?.data) {
    return Buffer.from(part.body.data, "base64url").toString("utf8")
  }
  for (const child of part.parts ?? []) {
    const html = findHtml(child)
    if (html) return html
  }
  return undefined
}
