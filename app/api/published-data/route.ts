import { NextResponse } from "next/server"

import { readPublishedJson } from "@/lib/published-data"

export const dynamic = "force-dynamic"

export async function GET(request: Request) {
  const relativePath = new URL(request.url).searchParams.get("path") ?? ""
  try {
    const value = await readPublishedJson<unknown>(relativePath)
    return NextResponse.json(value, {
      headers: { "Cache-Control": "public, max-age=60, stale-while-revalidate=30" },
    })
  } catch (error) {
    const message = error instanceof Error ? error.message : "Published data could not be loaded."
    return NextResponse.json({ error: message }, { status: 502, headers: { "Cache-Control": "no-store" } })
  }
}
