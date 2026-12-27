import { NextResponse } from "next/server"

import { BANKRUPTCY_COURTS } from "@/features/bankruptcy/courts"
import { BANKRUPTCY_FEED_BATCH_SIZE, getBankruptcyBatchPayload, getBankruptcyPayload, streamBankruptcyFeedResults } from "@/features/bankruptcy/bankruptcy-feed-service"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams
  const court = (params.get("court") ?? "").trim().toLowerCase()
  const chapter = (params.get("chapter") ?? "").trim()
  const petitionType = (params.get("petitionType") ?? "").trim()
  const debtor = (params.get("debtor") ?? "").trim()
  const forceRefresh = params.get("refresh") === "1"
  const stream = params.get("stream") === "1"
  const batchParam = params.get("batch")
  const batch = batchParam === null ? null : Number(batchParam)

  if (court && !BANKRUPTCY_COURTS.some((item) => item.code === court)) {
    return NextResponse.json({ error: "Unknown bankruptcy court code." }, { status: 400 })
  }
  if (chapter.length > 20 || petitionType.length > 40 || debtor.length > 120) {
    return NextResponse.json({ error: "Bankruptcy filter is too long." }, { status: 400 })
  }
  if (batch !== null && (!Number.isInteger(batch) || batch < 0 || batch >= Math.ceil(BANKRUPTCY_COURTS.length / BANKRUPTCY_FEED_BATCH_SIZE))) {
    return NextResponse.json({ error: "Unknown bankruptcy feed batch." }, { status: 400 })
  }

  try {
    const filters = { court, chapter, petitionType, debtor }
    if (stream) {
      const iterator = streamBankruptcyFeedResults(forceRefresh)
      const encoder = new TextEncoder()
      const body = new ReadableStream<Uint8Array>({
        async pull(controller) {
          try {
            const next = await iterator.next()
            if (next.done) {
              controller.close()
              return
            }
            controller.enqueue(encoder.encode(`${JSON.stringify(next.value)}\n`))
          } catch (error) {
            const message = error instanceof Error ? error.message : "Bankruptcy feeds could not be loaded."
            controller.enqueue(encoder.encode(`${JSON.stringify({ type: "error", error: message })}\n`))
            controller.close()
          }
        },
        async cancel() {
          await iterator.return(undefined)
        },
      })
      return new Response(body, {
        headers: {
          "Cache-Control": "no-store, max-age=0, no-transform",
          "Content-Type": "application/x-ndjson; charset=utf-8",
          "X-Accel-Buffering": "no",
          "X-Content-Type-Options": "nosniff",
        },
      })
    }
    const payload = batch === null
      ? await getBankruptcyPayload(filters, forceRefresh)
      : await getBankruptcyBatchPayload(batch, filters, forceRefresh)
    return NextResponse.json(payload, {
      headers: {
        "Cache-Control": "no-store, max-age=0",
        "X-Content-Type-Options": "nosniff",
      },
    })
  } catch (error) {
    console.error("Bankruptcy RSS aggregation failed.", error)
    return NextResponse.json({ error: "Bankruptcy RSS feeds are temporarily unavailable." }, {
      status: 502,
      headers: { "Cache-Control": "no-store, max-age=0" },
    })
  }
}
