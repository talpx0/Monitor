export type RateUnit = "percent" | "basis_points" | "dollars" | "index"

export type RateSeriesConfig = {
  id: string
  label: string
  group: "policy" | "treasury" | "credit" | "liquidity"
  unit: RateUnit
}

export const RATE_SERIES: RateSeriesConfig[] = [
  ["DFEDTARU", "Fed target upper bound", "policy", "percent"],
  ["DFEDTARL", "Fed target lower bound", "policy", "percent"],
  ["IORB", "IORB", "policy", "percent"],
  ["RRPONTSYAWARD", "ON RRP", "policy", "percent"],
  ["SRFTSYD", "Standing repo operations", "policy", "percent"],
  ["DPCREDIT", "Discount window", "policy", "percent"],
  ["EFFR", "EFFR", "policy", "percent"],
  ["OBFR", "OBFR", "policy", "percent"],
  ["SOFR", "SOFR", "policy", "percent"],
  ["DCPF3M", "Financial commercial paper", "policy", "percent"],
  ["DCPN3M", "Nonfinancial commercial paper", "policy", "percent"],
  ["DGS1MO", "1M", "treasury", "percent"],
  ["DGS3MO", "3M", "treasury", "percent"],
  ["DGS6MO", "6M", "treasury", "percent"],
  ["DGS1", "1Y", "treasury", "percent"],
  ["DGS2", "2Y", "treasury", "percent"],
  ["DGS3", "3Y", "treasury", "percent"],
  ["DGS5", "5Y", "treasury", "percent"],
  ["DGS7", "7Y", "treasury", "percent"],
  ["DGS10", "10Y", "treasury", "percent"],
  ["DGS20", "20Y", "treasury", "percent"],
  ["DGS30", "30Y", "treasury", "percent"],
  ["BAMLC0A0CM", "Investment-grade OAS", "credit", "basis_points"],
  ["BAMLH0A0HYM2", "High-yield OAS", "credit", "basis_points"],
  ["DFII10", "10Y real yield", "credit", "percent"],
  ["T10YIE", "10Y breakeven inflation", "credit", "percent"],
  ["THREEFYTP10", "10Y term premium", "credit", "percent"],
  ["WALCL", "Federal Reserve total assets", "liquidity", "dollars"],
  ["WRESBAL", "Bank reserve balances", "liquidity", "dollars"],
  ["RRPONTSYD", "Overnight reverse repo balance", "liquidity", "dollars"],
  ["WTREGEN", "Treasury General Account", "liquidity", "dollars"],
  ["DPRIME", "Bank prime rate", "liquidity", "percent"],
  ["STLFSI4", "Financial stress index", "liquidity", "index"],
].map(([id, label, group, unit]) => ({ id, label, group, unit } as RateSeriesConfig))

export const RATE_BY_ID = Object.fromEntries(RATE_SERIES.map((series) => [series.id, series])) as Record<string, RateSeriesConfig>
export const TREASURY_IDS = RATE_SERIES.filter((series) => series.group === "treasury").map((series) => series.id)

export type RateObservation = { date: string; value: number | null }
export type RatePayload = {
  series: Record<string, { config: RateSeriesConfig; observations: RateObservation[] }>
  refreshedAt: string
  errors: string[]
}
