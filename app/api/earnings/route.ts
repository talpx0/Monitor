import { NextResponse } from "next/server"

const spreadsheetId = process.env.EARNINGS_SHEET_ID ?? "1zcNPWcvqmbXruj6tu3jD7dow3CcQ8f0RpEsR1boJQn4"
const sheetName = process.env.EARNINGS_SHEET_NAME ?? "TradyticsData"
const upcomingSheetName = process.env.EARNINGS_UPCOMING_SHEET_NAME ?? "UpcomingEarnings"

type SheetCell = { v?: unknown }

export async function GET() {
  const [rows, upcomingRows] = await Promise.all([readSheet(sheetName), readSheet(upcomingSheetName)])
  const days = new Map<string, { date: string; complete: boolean; rows: Array<Record<string, unknown>> }>()

  for (const record of rows) {
    const date = normalizeDate(cell(record, "earnings_date", 0))
    if (!date) continue
    if (!days.has(date)) days.set(date, { date, complete: false, rows: [] })
    const day = days.get(date)!
    const ticker = String(cell(record, "ticker", 1) ?? "").trim()
    if (!ticker) {
      day.complete = true
      continue
    }
    const epsActual = numberOrNull(cell(record, "eps_actual", 4))
    const epsEstimate = numberOrNull(cell(record, "eps_estimate", 5))
    const revenueActual = numberOrNull(cell(record, "revenue_actual", 6))
    const revenueEstimate = numberOrNull(cell(record, "revenue_estimate", 7))
    day.rows.push({
      ticker,
      name: String(cell(record, "company_name", 2) ?? ""),
      exchange: String(cell(record, "exchange", -1) ?? "").trim() || null,
      session: String(cell(record, "session", 3) ?? "Unspecified"),
      marketCap: numberOrNull(cell(record, "market_cap", 8)),
      priceChangeSinceEarnings: numberOrNull(cell(record, "price_change_since_earnings", -1)),
      eps: epsActual,
      epsEstimate,
      revenue: revenueActual,
      revenueEstimate,
      epsSurprise: surprise(epsActual, epsEstimate),
      revenueSurprise: surprise(revenueActual, revenueEstimate),
      result: result(epsActual, epsEstimate, revenueActual, revenueEstimate),
    })
  }

  const upcoming = new Map<string, { date: string; complete: boolean; rows: Array<Record<string, unknown>> }>()
  for (const record of upcomingRows) {
    const date = normalizeDate(cell(record, "earnings_date", 0))
    const ticker = String(cell(record, "ticker", 1) ?? "").trim()
    if (!date || !ticker) continue
    if (!upcoming.has(date)) upcoming.set(date, { date, complete: true, rows: [] })
    upcoming.get(date)!.rows.push({
      ticker,
      name: String(cell(record, "company_name", 2) ?? "").trim(),
      exchange: String(cell(record, "exchange", -1) ?? "").trim() || null,
      session: String(cell(record, "session", 3) ?? "Unspecified").trim() || "Unspecified",
      eps: null,
      epsEstimate: numberOrNull(cell(record, "eps_estimate", 4)),
      revenue: null,
      revenueEstimate: numberOrNull(cell(record, "revenue_estimate", 5)),
      marketCap: numberOrNull(cell(record, "market_cap", 6)),
      epsSurprise: null,
      revenueSurprise: null,
      result: "Upcoming",
      confirmed: normalizeConfirmed(cell(record, "confirmed", 7)),
    })
  }

  return NextResponse.json(
    {
      today: new Date().toISOString().slice(0, 10),
      provider: "Google Sheets · TradyticsData + UpcomingEarnings",
      days: [...days.values()],
      upcoming: [...upcoming.values()],
    },
    { headers: { "Cache-Control": "no-store, no-cache, must-revalidate" } }
  )
}

async function readSheet(name: string) {
  const query = new URLSearchParams({ tqx: "out:json", sheet: name })
  const response = await fetch(`https://docs.google.com/spreadsheets/d/${spreadsheetId}/gviz/tq?${query}`, { cache: "no-store" })
  if (!response.ok) throw new Error(`Unable to read the ${name} sheet.`)
  const source = await response.text()
  const match = source.match(/google\.visualization\.Query\.setResponse\(([\s\S]*)\);?$/)
  if (!match) throw new Error(`Unexpected response from the ${name} sheet.`)
  const table = JSON.parse(match[1]).table as {
    cols?: Array<{ label?: string }>
    rows?: Array<{ c?: SheetCell[] }>
  }
  const headers = (table.cols ?? []).map((column) => String(column.label ?? "").trim().toLowerCase())
  return (table.rows ?? []).map((row) => ({
    headers,
    values: (row.c ?? []).map((cell) => cell?.v ?? null),
  }))
}

function cell(record: { headers: string[]; values: unknown[] }, header: string, fallbackIndex: number) {
  const index = record.headers.indexOf(header)
  return record.values[index >= 0 ? index : fallbackIndex] ?? null
}

function numberOrNull(value: unknown) {
  if (typeof value === "number" && Number.isFinite(value)) return value
  if (typeof value === "string" && value.trim() && Number.isFinite(Number(value))) return Number(value)
  return null
}

function normalizeDate(value: unknown) {
  if (typeof value !== "string") return null
  const match = value.match(/^(?:Date\()?([0-9]{4})[-,](\d{1,2})[-,](\d{1,2})\)?$/)
  if (!match) return /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : null
  const month = value.startsWith("Date(") ? Number(match[2]) + 1 : Number(match[2])
  return `${match[1]}-${String(month).padStart(2, "0")}-${match[3].padStart(2, "0")}`
}

function normalizeConfirmed(value: unknown): "Confirmed" | "Estimated" | "Unknown" {
  const normalized = String(value ?? "").trim().toLowerCase()
  if (normalized === "confirmed") return "Confirmed"
  if (normalized === "estimated") return "Estimated"
  return "Unknown"
}

function surprise(actual: number | null, estimate: number | null) {
  if (actual == null || estimate == null || estimate === 0) return null
  return ((actual - estimate) / Math.abs(estimate)) * 100
}

function result(epsActual: number | null, epsEstimate: number | null, revenueActual: number | null, revenueEstimate: number | null) {
  const eps = compare(epsActual, epsEstimate)
  const revenue = compare(revenueActual, revenueEstimate)
  if (eps === "Beat" && revenue === "Beat") return "Double beat"
  if (eps === "Miss" && revenue === "Miss") return "Double miss"
  if (eps === "Unknown" && revenue === "Unknown") return "Unavailable"
  return `EPS: ${eps} / Rev: ${revenue}`
}

function compare(actual: number | null, estimate: number | null) {
  if (actual == null || estimate == null) return "Unknown"
  if (Math.abs(actual - estimate) < 1e-10 * Math.max(1, Math.abs(actual), Math.abs(estimate))) return "In line"
  return actual > estimate ? "Beat" : "Miss"
}
