import { NextResponse } from "next/server"

import { RATE_SERIES, type RatePayload } from "@/lib/rates"

export const revalidate = 900
export const dynamic = "force-dynamic"

async function fetchSeries(id: string, apiKey: string) {
  const url = new URL("https://api.stlouisfed.org/fred/series/observations")
  url.searchParams.set("series_id", id)
  url.searchParams.set("api_key", apiKey)
  url.searchParams.set("file_type", "json")
  url.searchParams.set("sort_order", "asc")
  const response = await fetch(url, { next: { revalidate: 900 } })
  if (!response.ok) throw new Error(`${id}: FRED returned ${response.status}`)
  const body = (await response.json()) as { observations?: Array<{ date: string; value: string }> }
  if (!body.observations) throw new Error(`${id}: missing observations`)
  return body.observations.map((observation) => ({
    date: observation.date,
    value: observation.value === "." ? null : Number(observation.value),
  }))
}

async function mapWithConcurrency<T, R>(items: T[], limit: number, work: (item: T) => Promise<R>) {
  const results: R[] = []
  let cursor = 0
  async function worker() {
    while (cursor < items.length) {
      const index = cursor++
      results[index] = await work(items[index])
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker))
  return results
}

export async function GET() {
  const apiKey = process.env.FRED_API_KEY
  if (!apiKey) return NextResponse.json({ error: "FRED_API_KEY is not configured" }, { status: 503 })

  const series: RatePayload["series"] = {}
  const errors: string[] = []
  await mapWithConcurrency(RATE_SERIES, 6, async (config) => {
    try {
      series[config.id] = { config, observations: await fetchSeries(config.id, apiKey) }
    } catch (error) {
      errors.push(error instanceof Error ? error.message : `${config.id}: unknown error`)
    }
  })
  return NextResponse.json({ series, refreshedAt: new Date().toISOString(), errors } satisfies RatePayload, {
    headers: { "Cache-Control": "s-maxage=900, stale-while-revalidate=60" },
  })
}
