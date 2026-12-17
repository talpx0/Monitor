import { NextResponse } from "next/server"

import reverseEarnings from "@/data/reverse-earnings.json"
import upcomingEarnings from "@/data/upcoming-earnings.json"

type EarningsRecord = {
  earnings_date?: unknown
  ticker?: unknown
  company_name?: unknown
  exchange?: unknown
  session?: unknown
  eps_actual?: unknown
  eps_estimate?: unknown
  revenue_actual?: unknown
  revenue_estimate?: unknown
  market_cap?: unknown
  price_change_since_earnings?: unknown
  confirmed?: unknown
}

type EarningsFile = { rows: EarningsRecord[] }

export async function GET() {
  const rows = (reverseEarnings as EarningsFile).rows
  const upcomingRows = (upcomingEarnings as EarningsFile).rows
  const days = new Map<string, { date: string; complete: boolean; rows: Array<Record<string, unknown>> }>()

  for (const record of rows) {
    const date = normalizeDate(record.earnings_date)
    const ticker = String(record.ticker ?? "").trim()
    if (!date || !ticker) continue

    if (!days.has(date)) days.set(date, { date, complete: true, rows: [] })
    const day = days.get(date)!
    const epsActual = numberOrNull(record.eps_actual)
    const epsEstimate = numberOrNull(record.eps_estimate)
    const revenueActual = numberOrNull(record.revenue_actual)
    const revenueEstimate = numberOrNull(record.revenue_estimate)
    day.rows.push({
      ticker,
      name: String(record.company_name ?? "").trim(),
      exchange: String(record.exchange ?? "").trim() || null,
      session: displaySession(record.session),
      marketCap: numberOrNull(record.market_cap),
      priceChangeSinceEarnings: percentFraction(record.price_change_since_earnings),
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
    const date = normalizeDate(record.earnings_date)
    const ticker = String(record.ticker ?? "").trim()
    if (!date || !ticker) continue

    if (!upcoming.has(date)) upcoming.set(date, { date, complete: true, rows: [] })
    upcoming.get(date)!.rows.push({
      ticker,
      name: String(record.company_name ?? "").trim(),
      exchange: String(record.exchange ?? "").trim() || null,
      session: displaySession(record.session),
      eps: null,
      epsEstimate: numberOrNull(record.eps_estimate),
      revenue: null,
      revenueEstimate: numberOrNull(record.revenue_estimate),
      marketCap: numberOrNull(record.market_cap),
      epsSurprise: null,
      revenueSurprise: null,
      result: "Upcoming",
      confirmed: normalizeConfirmed(record.confirmed),
    })
  }

  return NextResponse.json(
    {
      today: new Date().toISOString().slice(0, 10),
      provider: "Local JSON · reverse-earnings.json + upcoming-earnings.json",
      days: [...days.values()],
      upcoming: [...upcoming.values()],
    },
    { headers: { "Cache-Control": "no-store, no-cache, must-revalidate" } }
  )
}

function numberOrNull(value: unknown) {
  if (typeof value === "number" && Number.isFinite(value)) return value
  if (typeof value === "string" && value.trim() && Number.isFinite(Number(value))) return Number(value)
  return null
}

function percentFraction(value: unknown) {
  if (typeof value === "number" && Number.isFinite(value)) return value / 100
  if (typeof value !== "string" || !value.trim()) return null
  const normalized = value.trim()
  const amount = Number(normalized.endsWith("%") ? normalized.slice(0, -1) : normalized)
  return Number.isFinite(amount) ? amount / 100 : null
}

function normalizeDate(value: unknown) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null
  const date = new Date(`${value}T00:00:00Z`)
  return Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value ? null : value
}

function displaySession(value: unknown) {
  const normalized = String(value ?? "").trim().toLowerCase()
  if (normalized === "before_open") return "Before open"
  if (normalized === "after_close") return "After-hours"
  return normalized ? normalized.replaceAll("_", " ") : "Unspecified"
}

function normalizeConfirmed(value: unknown): "Confirmed" | "Estimated" | "Unknown" {
  const normalized = String(value ?? "").trim().toLowerCase()
  if (normalized === "confirmed" || normalized === "true") return "Confirmed"
  if (normalized === "estimated" || normalized === "false") return "Estimated"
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
