import { getDateTimeFormatter } from "@/lib/intl-formatters"

export type EarningsMode = "reverse" | "earnings"

export type EarningsRow = {
  ticker: string
  exchange?: string | null
  name: string
  priceChangeSinceEarnings?: number | null
  marketCap: number | null
  eps: number | null
  epsEstimate: number | null
  revenue: number | null
  revenueEstimate: number | null
  epsSurprise: number | null
  revenueSurprise: number | null
  result: string
  session: string
  confirmed?: "Confirmed" | "Unconfirmed" | "Estimated" | "Unknown"
}

export type EarningsDay = {
  date: string
  rows: EarningsRow[]
  complete?: boolean
}

export function combineEarningsDays(history: EarningsDay[], upcoming: EarningsDay[] = []) {
  const byDate = new Map<string, Map<string, EarningsRow>>()

  for (const day of [...history, ...upcoming]) {
    const rowsByTicker = byDate.get(day.date) ?? new Map<string, EarningsRow>()
    for (const row of day.rows) {
      const key = row.ticker.toUpperCase()
      const previous = rowsByTicker.get(key)
      if (!previous) {
        rowsByTicker.set(key, row)
        continue
      }

      const hasReportedResult = row.eps != null || row.revenue != null
      const previousHasReportedResult = previous.eps != null || previous.revenue != null
      rowsByTicker.set(key, {
        ...previous,
        ...row,
        exchange: row.exchange ?? previous.exchange,
        name: row.name || previous.name,
        session: row.session === "Unspecified" ? previous.session : row.session,
        eps: row.eps ?? previous.eps,
        epsEstimate: row.epsEstimate ?? previous.epsEstimate,
        revenue: row.revenue ?? previous.revenue,
        revenueEstimate: row.revenueEstimate ?? previous.revenueEstimate,
        marketCap: row.marketCap ?? previous.marketCap,
        epsSurprise: row.epsSurprise ?? previous.epsSurprise,
        revenueSurprise: row.revenueSurprise ?? previous.revenueSurprise,
        priceChangeSinceEarnings: row.priceChangeSinceEarnings ?? previous.priceChangeSinceEarnings,
        result: hasReportedResult || !previousHasReportedResult ? row.result : previous.result,
        confirmed: row.confirmed ?? previous.confirmed,
      })
    }
    byDate.set(day.date, rowsByTicker)
  }

  return [...byDate.entries()]
    .map(([date, rows]) => ({ date, complete: [...history, ...upcoming].find((day) => day.date === date)?.complete, rows: [...rows.values()] }))
    .sort((left, right) => left.date.localeCompare(right.date))
}

export type EarningsResponse = {
  today: string
  provider?: string
  days: EarningsDay[]
  upcoming?: EarningsDay[]
}

const sampleRows: EarningsRow[] = [
  {
    ticker: "NVDA",
    exchange: "NASDAQ",
    name: "NVIDIA Corporation",
    marketCap: 4.1e12,
    eps: 1.46,
    epsEstimate: 1.35,
    revenue: 57.0e9,
    revenueEstimate: 55.3e9,
    epsSurprise: 8.4,
    revenueSurprise: 3.1,
    result: "Double beat",
    session: "After-hours",
  },
  {
    ticker: "MSFT",
    exchange: "NASDAQ",
    name: "Microsoft Corporation",
    marketCap: 3.7e12,
    eps: 3.65,
    epsEstimate: 3.55,
    revenue: 77.7e9,
    revenueEstimate: 76.6e9,
    epsSurprise: 2.8,
    revenueSurprise: 1.4,
    result: "EPS: Beat / Rev: Beat",
    session: "After-hours",
  },
  {
    ticker: "JPM",
    exchange: "NYSE",
    name: "JPMorgan Chase & Co.",
    marketCap: 8.2e11,
    eps: 4.81,
    epsEstimate: 4.87,
    revenue: 4.6e10,
    revenueEstimate: 4.57e10,
    epsSurprise: -1.2,
    revenueSurprise: 0.7,
    result: "EPS: Miss / Rev: Beat",
    session: "Before open",
  },
  {
    ticker: "AAPL",
    exchange: "NASDAQ",
    name: "Apple Inc.",
    marketCap: 4.0e12,
    eps: 2.18,
    epsEstimate: 2.09,
    revenue: 1.02e11,
    revenueEstimate: 9.97e10,
    epsSurprise: 4.1,
    revenueSurprise: 2.3,
    result: "Double beat",
    session: "After-hours",
  },
]

function newYorkDate() {
  const parts = getDateTimeFormatter("en-US", {
    timeZone: "America/New_York",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date())
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]))
  return `${values.year}-${values.month}-${values.day}`
}

const iso = newYorkDate()

export const fallbackEarnings: EarningsResponse = {
  today: iso,
  provider: "Local preview",
  days: [{ date: iso, rows: sampleRows, complete: true }],
  upcoming: [
    {
      date: iso,
      rows: sampleRows.map((row) => ({ ...row, confirmed: "Estimated" })),
      complete: false,
    },
  ],
}

export function normalizeEarningsResponse(value: unknown): EarningsResponse {
  if (!value || typeof value !== "object") return fallbackEarnings
  const input = value as Partial<EarningsResponse> & {
    groups?: Record<
      string,
      Record<
        string,
        { original: string; companies?: Array<Record<string, unknown>> }
      >
    >
  }
  if (Array.isArray(input.days))
    return {
      ...fallbackEarnings,
      ...input,
      days: input.days.map((day) => ({
        ...day,
        rows: day.rows.filter(hasReportedResult),
      })),
    }

  const days = new Map<string, EarningsDay>()
  Object.values(input.groups ?? {}).forEach((group) => {
    Object.values(group).forEach((item) => {
      if (!item?.original || !Array.isArray(item.companies)) return
      days.set(item.original, {
        date: item.original,
        complete: true,
        rows: item.companies.map((company) => ({
          ticker: String(company.ticker ?? ""),
          exchange:
            typeof company.exchange === "string"
              ? company.exchange
              : typeof company.listingExchange === "string"
                ? company.listingExchange
                : null,
          name: String(company.name ?? ""),
          priceChangeSinceEarnings: numberOrNull(company.priceChangeSinceEarnings),
          marketCap: numberOrNull(company.marketCap),
          eps: numberOrNull(company.epsActual),
          epsEstimate: numberOrNull(company.epsEstimate),
          revenue: numberOrNull(company.revenueActual),
          revenueEstimate: numberOrNull(company.revenueEstimate),
          epsSurprise: numberOrNull(company.eps),
          revenueSurprise: numberOrNull(company.revenue),
          result: String(company.result ?? "Unavailable"),
          session: String(company.session ?? "Unspecified"),
        })).filter(hasReportedResult),
      })
    })
  })
  return {
    today: typeof input.today === "string" ? input.today : iso,
    provider: "Google Sheets",
    days: [...days.values()],
    upcoming: fallbackEarnings.upcoming,
  }
}

function hasReportedResult(row: EarningsRow) {
  return row.result?.toLowerCase() !== "upcoming" && (row.eps != null || row.revenue != null)
}

function numberOrNull(value: unknown) {
  return typeof value === "number" && Number.isFinite(value) ? value : null
}
