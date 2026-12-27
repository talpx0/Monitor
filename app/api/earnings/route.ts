import { NextResponse } from "next/server"

import reverseEarnings from "@/data/reverse-earnings.json"
import upcomingEarnings from "@/data/upcoming-earnings.json"
import { getDateTimeFormatter } from "@/lib/intl-formatters"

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

type EarningsFile = { rows: EarningsRecord[]; priceUpdatedAt?: string }

export const dynamic = "force-dynamic"
export const revalidate = 0

export async function GET() {
  const [historicalFile, upcomingFile] = await Promise.all([
    readPublishedFile("reverse-earnings.json", reverseEarnings as EarningsFile),
    readPublishedFile("upcoming-earnings.json", upcomingEarnings as EarningsFile),
  ])
  const today = newYorkDate()
  const rows = historicalFile.rows.filter(record => {
    const date = normalizeDate(record.earnings_date)
    return date !== null && date <= today
      && (numberOrNull(record.eps_actual) !== null || numberOrNull(record.revenue_actual) !== null)
  })
  // A provider can emit multiple forecast records for the same symbol/date
  // (for example, one sparse confirmed row and one row with estimates). Keep
  // the most useful record for the calendar and ignore stale future-feed rows.
  const upcomingByEvent = new Map<string, EarningsRecord>()
  const upcomingScore = (record: EarningsRecord) =>
    Number(numberOrNull(record.eps_estimate) !== null)
    + Number(numberOrNull(record.revenue_estimate) !== null)
    + Number(normalizeConfirmed(record.confirmed) === "Confirmed")
  for (const record of upcomingFile.rows) {
    const date = normalizeDate(record.earnings_date)
    const ticker = String(record.ticker ?? "").trim()
    if (!date || date < today || !ticker) continue
    const key = `${date}|${ticker.toUpperCase()}`
    const existing = upcomingByEvent.get(key)
    if (!existing || upcomingScore(record) > upcomingScore(existing)) {
      upcomingByEvent.set(key, record)
    }
  }
  const upcomingRows = [...upcomingByEvent.values()]
  const priceUpdate = await ensurePriceUpdate(historicalFile.priceUpdatedAt)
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
      result: normalizeConfirmed(record.confirmed) === "Confirmed" ? "Confirmed" : "Unconfirmed",
      confirmed: normalizeConfirmed(record.confirmed),
    })
  }

  return NextResponse.json(
    {
      today,
      provider: "GitHub JSON · reverse-earnings.json + upcoming-earnings.json",
      priceUpdate,
      days: [...days.values()],
      upcoming: [...upcoming.values()],
    },
    { headers: { "Cache-Control": "no-store, no-cache, must-revalidate" } }
  )
}

const repository = "talpx0/Monitor"
const branch = "main"
const workflow = "prices.yml"
const freshnessMs = 15 * 60 * 1000
const marketTime = getDateTimeFormatter("en-US", {
  timeZone: "America/New_York",
  weekday: "short",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
})
let recentDispatchAt = 0
let dispatchInFlight: Promise<PriceUpdateState> | null = null

type PriceUpdateState = { status: string; runId?: number; priceUpdatedAt?: string }

async function ensurePriceUpdate(lastUpdated?: string): Promise<PriceUpdateState> {
  const timestamp = Date.parse(lastUpdated ?? "")
  const age = Date.now() - timestamp
  if (Number.isFinite(timestamp) && age >= 0 && age < freshnessMs) {
    return { status: "fresh", priceUpdatedAt: new Date(timestamp).toISOString() }
  }
  if (!marketWindowIsOpen()) return { status: "outside_window" }
  if (dispatchInFlight) return dispatchInFlight
  dispatchInFlight = startPriceWorkflow(timestamp)
  try {
    return await dispatchInFlight
  } finally {
    dispatchInFlight = null
  }
}

function marketWindowIsOpen() {
  const parts = Object.fromEntries(marketTime.formatToParts(new Date()).map(part => [part.type, part.value]))
  const weekday = ["Mon", "Tue", "Wed", "Thu", "Fri"].includes(parts.weekday)
  const minute = Number(parts.hour) * 60 + Number(parts.minute)
  return weekday && minute >= 240 && minute <= 1215
}

async function startPriceWorkflow(priceUpdatedAt: number): Promise<PriceUpdateState> {
  const token = process.env.GITHUB_TOKEN
  if (!token) return { status: "token_missing" }
  if (Date.now() - recentDispatchAt < freshnessMs) return { status: "rate_limited" }
  try {
    const list = await githubRequest(token, `/actions/workflows/${workflow}/runs?branch=${branch}&per_page=10`)
    if (!list.ok) throw new Error(`GitHub workflow status check failed (${list.status})`)
    const result = await list.json()
    const runs = Array.isArray(result.workflow_runs) ? result.workflow_runs : []
    const active = runs.find((run: { status?: string }) => run.status === "queued" || run.status === "in_progress")
    if (active) return { status: "running", runId: active.id }

    // Workflow history is a distributed cooldown/rate limit, including across server instances.
    const recentlyStarted = runs.find((run: { created_at?: string }) => {
      const created = Date.parse(run.created_at ?? "")
      return Number.isFinite(created) && Date.now() - created < freshnessMs
    })
    if (recentlyStarted) {
      const freshAfterRun = Number.isFinite(priceUpdatedAt) && priceUpdatedAt > Date.parse(recentlyStarted.created_at ?? "")
      return { status: freshAfterRun ? "fresh" : "rate_limited", runId: recentlyStarted.id }
    }

    const dispatch = await githubRequest(token, `/actions/workflows/${workflow}/dispatches`, {
      method: "POST",
      body: JSON.stringify({ ref: branch }),
    })
    if (!dispatch.ok) throw new Error(`GitHub workflow dispatch failed (${dispatch.status})`)
    const body = await dispatch.json().catch(() => ({}))
    recentDispatchAt = Date.now()
    return { status: "dispatched", runId: body.workflow_run_id }
  } catch (error) {
    console.error("Unable to request price update:", error)
    return { status: "unavailable" }
  }
}

async function githubRequest(token: string, path: string, init: RequestInit = {}) {
  return fetch(`https://api.github.com/repos/${repository}${path}`, {
    ...init,
    headers: {
      Accept: "application/vnd.github+json",
      Authorization: `Bearer ${token}`,
      "X-GitHub-Api-Version": "2022-11-28",
      "Content-Type": "application/json",
      ...init.headers,
    },
    cache: "no-store",
    signal: AbortSignal.timeout(15000),
  })
}

async function readPublishedFile(name: string, fallback: EarningsFile): Promise<EarningsFile> {
  try {
    const response = await fetch(
      `https://raw.githubusercontent.com/talpx0/Monitor/main/data/${name}?v=${Date.now()}`,
      { cache: "no-store" }
    )
    if (!response.ok) return fallback
    const value: unknown = await response.json()
    if (!value || typeof value !== "object" || !Array.isArray((value as EarningsFile).rows)) return fallback
    return value as EarningsFile
  } catch {
    return fallback
  }
}

function numberOrNull(value: unknown) {
  if (typeof value === "number" && Number.isFinite(value)) return value
  if (typeof value === "string" && value.trim() && Number.isFinite(Number(value))) return Number(value)
  return null
}

function newYorkDate() {
  const parts = getDateTimeFormatter("en-US", {
    timeZone: "America/New_York",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date())
  const values = Object.fromEntries(parts.map(part => [part.type, part.value]))
  return `${values.year}-${values.month}-${values.day}`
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

function normalizeConfirmed(value: unknown): "Confirmed" | "Unconfirmed" | "Unknown" {
  const normalized = String(value ?? "").trim().toLowerCase()
  if (normalized === "confirmed" || normalized === "true") return "Confirmed"
  if (normalized === "estimated" || normalized === "false") return "Unconfirmed"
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
