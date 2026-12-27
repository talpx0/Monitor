import { NextResponse } from "next/server"

import { MARKET_PERIODS, type MarketPeriod, type WatchlistStock } from "@/features/watchlist/types"
import { getDateTimeFormatter } from "@/lib/intl-formatters"

export const dynamic = "force-dynamic"
export const revalidate = 0

type SheetCell = { v?: unknown; f?: string } | null
type SheetRow = { c?: SheetCell[] }
type SheetTable = { rows?: SheetRow[] }
type SheetRecord = {
  mainCategory: string
  subcategory: string
  stock: WatchlistStock
}

export async function GET() {
  const spreadsheetId = process.env.GOOGLE_WATCHLIST_SPREADSHEET_ID
  if (!spreadsheetId) {
    return NextResponse.json({ error: "GOOGLE_WATCHLIST_SPREADSHEET_ID is not configured." }, { status: 503 })
  }

  try {
    const records = await readWatchlist(spreadsheetId)
    const categories = new Map<string, Map<string, Map<string, WatchlistStock>>>()

    for (const record of records) {
      if (!categories.has(record.mainCategory)) categories.set(record.mainCategory, new Map())
      const subcategories = categories.get(record.mainCategory)!
      if (!subcategories.has(record.subcategory)) subcategories.set(record.subcategory, new Map())
      const stocks = subcategories.get(record.subcategory)!
      if (!stocks.has(record.stock.ticker)) stocks.set(record.stock.ticker, record.stock)
    }

    return NextResponse.json({
      categories: [...categories].map(([name, subcategories]) => ({
        name,
        subcategories: [...subcategories].map(([subcategoryName, stocks]) => ({
          name: subcategoryName,
          stocks: [...stocks.values()],
        })),
      })),
      availablePeriods: MARKET_PERIODS.filter((period) => records.some((record) => record.stock.changes[period] != null)),
      refreshedAt: new Date().toISOString(),
      source: "google-sheets",
    }, { headers: { "Cache-Control": "no-store, max-age=0" } })
  } catch (error) {
    console.error("Watchlist Google Sheets request failed.", error)
    return NextResponse.json({
      error: error instanceof Error ? error.message : "Watchlist data could not be loaded.",
    }, { status: 502, headers: { "Cache-Control": "no-store, max-age=0" } })
  }
}

async function readWatchlist(spreadsheetId: string): Promise<SheetRecord[]> {
  const query = new URLSearchParams({ tqx: "out:json", sheet: "Watchlist", range: "A2:R" })
  const response = await fetch(`https://docs.google.com/spreadsheets/d/${spreadsheetId}/gviz/tq?${query}`, { cache: "no-store" })
  if (response.status === 401 || response.status === 403) {
    throw new Error("Google denied access to the Watchlist sheet. Share it as anyone-with-the-link viewer or configure Google credentials.")
  }
  if (!response.ok) throw new Error(`Google Sheets request failed (${response.status}).`)

  const source = await response.text()
  const match = source.match(/google\.visualization\.Query\.setResponse\(([\s\S]*?)\);?\s*$/)
  if (!match) throw new Error("Google Sheets returned an unexpected response.")
  const table = JSON.parse(match[1]).table as SheetTable
  const timezone = process.env.GOOGLE_WATCHLIST_TIME_ZONE || Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC"

  return (table.rows ?? []).flatMap(({ c = [] }) => {
    const mainCategory = cellText(c[0])
    const subcategory = cellText(c[1]) || "Other"
    const ticker = cellText(c[2]).toUpperCase()
    if (!mainCategory || !ticker) return []

    const companyName = cellText(c[3]) || ticker
    const price = cellNumber(c[4])
    const marketCap = cellNumber(c[5])
    const sharesOutstanding = cellNumber(c[6])
    const previousClose = cellNumber(c[8])
    const volume = cellNumber(c[9])
    const lastTradeTime = cellTimestamp(c[10], timezone)
    const dataDelayMinutes = cellNumber(c[11])
    const currency = cellText(c[12]) || null
    const exchange = cellText(c[13]) || null
    const changes = Object.fromEntries(MARKET_PERIODS.map((period) => [
      period,
      cellNumber(c[{
        "1D": 7,
        "1W": 14,
        "1M": 15,
        "3M": 16,
      }[period]]),
    ])) as Record<MarketPeriod, number | null>

    return [{
      mainCategory,
      subcategory,
      stock: {
        ticker,
        companyName,
        exchange,
        price,
        marketCap,
        sharesOutstanding,
        changePct: changes["1D"],
        previousClose,
        volume,
        lastTradeTime,
        dataDelayMinutes,
        currency,
        changes,
      },
    }]
  })
}

function cellText(cell: SheetCell): string {
  if (cell?.v == null || String(cell.v).trim() === "") return ""
  return String(cell.v).trim()
}

function cellNumber(cell: SheetCell): number | null {
  if (cell?.v == null || String(cell.v).trim() === "") return null
  const value = typeof cell.v === "number" ? cell.v : Number(String(cell.v).replace(/,/g, ""))
  return Number.isFinite(value) ? value : null
}

function cellTimestamp(cell: SheetCell, timezone: string): string | null {
  if (cell?.v == null || String(cell.v).trim() === "") return null
  const value = cell.v

  if (typeof value === "number") {
    const serialUtc = new Date(Date.UTC(1899, 11, 30) + value * 86_400_000)
    return wallTimeInTimezoneToIso({
      year: serialUtc.getUTCFullYear(), month: serialUtc.getUTCMonth() + 1, day: serialUtc.getUTCDate(),
      hour: serialUtc.getUTCHours(), minute: serialUtc.getUTCMinutes(), second: serialUtc.getUTCSeconds(),
    }, timezone)
  }

  const text = String(value)
  const googleDate = text.match(/^Date\((\d+),(\d+),(\d+)(?:,(\d+),(\d+),(\d+))?\)$/)
  if (googleDate) {
    return wallTimeInTimezoneToIso({
      year: Number(googleDate[1]), month: Number(googleDate[2]) + 1, day: Number(googleDate[3]),
      hour: Number(googleDate[4] ?? 0), minute: Number(googleDate[5] ?? 0), second: Number(googleDate[6] ?? 0),
    }, timezone)
  }

  const parsed = new Date(text)
  if (Number.isFinite(parsed.getTime())) return parsed.toISOString()
  // gviz formatted values are already rendered in the sheet's timezone.
  return cell.f?.trim() || null
}

type WallTime = { year: number; month: number; day: number; hour: number; minute: number; second: number }

function wallTimeInTimezoneToIso(wallTime: WallTime, timezone: string): string {
  const targetUtc = Date.UTC(wallTime.year, wallTime.month - 1, wallTime.day, wallTime.hour, wallTime.minute, wallTime.second)
  const formatter = getDateTimeFormatter("en-CA", {
    timeZone: timezone,
    year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23",
  })
  let candidate = targetUtc
  for (let attempt = 0; attempt < 4; attempt += 1) {
    const parts = Object.fromEntries(formatter.formatToParts(new Date(candidate)).map(({ type, value }) => [type, Number(value)]))
    const observedUtc = Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute, parts.second)
    const difference = targetUtc - observedUtc
    candidate += difference
    if (difference === 0) break
  }
  return new Date(candidate).toISOString()
}
