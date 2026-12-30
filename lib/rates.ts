export type RateUnit = "percent" | "basis_points" | "dollars" | "index"

export type RateSeriesConfig = {
  id: string
  label: string
  group: "policy" | "treasury"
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
  ["DGS2MO", "2M", "treasury", "percent"],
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
].map(([id, label, group, unit]) => ({ id, label, group, unit } as RateSeriesConfig))

export const RATE_BY_ID = Object.fromEntries(RATE_SERIES.map((series) => [series.id, series])) as Record<string, RateSeriesConfig>
export const TREASURY_IDS = RATE_SERIES.filter((series) => series.group === "treasury").map((series) => series.id)

export type RateObservation = { date: string; value: number | null }
export type RatePayload = {
  series: Record<string, { config: RateSeriesConfig; observations: RateObservation[] }>
  refreshedAt: string
  errors: string[]
}
