export const MARKET_PERIODS = ["1D", "1W", "1M", "3M", "YTD"] as const
export type MarketPeriod = (typeof MARKET_PERIODS)[number]

export type WatchlistStock = {
  ticker: string
  companyName: string
  exchange: string | null
  price: number | null
  marketCap: number | null
  sharesOutstanding: number | null
  changePct: number | null
  previousClose: number | null
  volume: number | null
  lastTradeTime: string | null
  dataDelayMinutes: number | null
  currency: string | null
  changes: Record<MarketPeriod, number | null>
}

export type WatchlistSubcategory = { name: string; stocks: WatchlistStock[] }
export type WatchlistCategory = { name: string; subcategories: WatchlistSubcategory[] }
export type WatchlistResponse = {
  categories: WatchlistCategory[]
  availablePeriods: MarketPeriod[]
  refreshedAt: string
  source: "google-sheets"
  error?: string
}

export function averageReturn(stocks: WatchlistStock[], period: MarketPeriod = "1D") {
  const returns = stocks
    .map((stock) => stock.changes[period])
    .filter((value): value is number => value != null && Number.isFinite(value))
  return returns.length
    ? returns.reduce((total, value) => total + value, 0) / returns.length
    : null
}
