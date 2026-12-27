import { createHmac, randomUUID } from "node:crypto"
import { NextResponse } from "next/server"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

const API_HOST = "api.webull.com"
const API_PATH = "/market-data/stocks/snapshots/list"
const MAX_SYMBOLS_PER_REQUEST = 100

export async function GET(request: Request) {
  const symbols = [...new Set((new URL(request.url).searchParams.get("symbols") ?? "")
    .split(",").map((symbol) => symbol.trim().toUpperCase()).filter(Boolean))]
  if (!symbols.length || symbols.length > MAX_SYMBOLS_PER_REQUEST || symbols.some((symbol) => !/^[A-Z0-9.-]{1,10}$/.test(symbol))) {
    return NextResponse.json({ error: `Provide 1–${MAX_SYMBOLS_PER_REQUEST} valid ticker symbols.` }, { status: 400 })
  }

  const appKey = process.env.WEBULL_APP_KEY
  const appSecret = process.env.WEBULL_APP_SECRET
  if (!appKey || !appSecret) {
    return NextResponse.json({ error: "Configure WEBULL_APP_KEY and WEBULL_APP_SECRET to load Webull stock snapshots." }, { status: 503 })
  }

  const query = {
    symbols: symbols.join(","),
    category: "US_STOCK",
    extend_hour_required: "false",
    overnight_required: "false",
  }
  const timestamp = new Date().toISOString().replace(/\.\d{3}Z$/, "Z")
  const nonce = randomUUID().replaceAll("-", "")
  const signedHeaders: Record<string, string> = {
    "x-app-key": appKey,
    "x-timestamp": timestamp,
    "x-signature-algorithm": "HMAC-SHA256",
    "x-signature-version": "1.0",
    "x-signature-nonce": nonce,
    host: API_HOST,
  }
  const parameters = { ...query, ...signedHeaders }
  const signatureString = `${API_PATH}&${Object.keys(parameters).sort().map((key) => `${key}=${parameters[key as keyof typeof parameters]}`).join("&")}`
  const encoded = encodeURIComponent(signatureString).replace(/[!'()*]/g, (character) => `%${character.charCodeAt(0).toString(16).toUpperCase()}`)
  const signature = createHmac("sha256", `${appSecret}&`).update(encoded).digest("base64")
  const upstreamUrl = new URL(`https://${API_HOST}${API_PATH}`)
  upstreamUrl.search = new URLSearchParams(query).toString()

  try {
    const response = await fetch(upstreamUrl, {
      headers: {
        ...signedHeaders,
        "x-signature": signature,
        "x-version": "v3",
        accept: "application/json",
      },
      cache: "no-store",
      signal: AbortSignal.timeout(10_000),
    })
    const body = await response.json().catch(() => null) as unknown
    if (!response.ok) {
      return NextResponse.json({ error: `Webull stock snapshots returned HTTP ${response.status}.` }, { status: response.status })
    }
    const snapshots = Array.isArray(body)
      ? body
      : body && typeof body === "object" && Array.isArray((body as { data?: unknown }).data)
        ? (body as { data: unknown[] }).data
        : []
    return NextResponse.json({ snapshots }, { headers: { "Cache-Control": "no-store" } })
  } catch {
    return NextResponse.json({ error: "Webull stock snapshots are unavailable." }, { status: 502 })
  }
}
