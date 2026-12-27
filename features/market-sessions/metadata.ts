/**
 * Human-facing exchange details for the calendars present in
 * data/market-session/market-calendars.json. Calendar IDs are kept as the stable join key.
 * Aliases are not represented in that source file, so this mapping contains
 * only the source's canonical IDs.
 */
export const MARKET_METADATA = {
  NYSE: { fullName: "New York Stock Exchange", shortName: "NYSE", jurisdiction: "United States", countryCode: "US", region: "Americas", assetClass: "Equities", timeZone: "America/New_York" },
  NASDAQ: { fullName: "Nasdaq Stock Market", shortName: "Nasdaq", jurisdiction: "United States", countryCode: "US", region: "Americas", assetClass: "Equities", timeZone: "America/New_York" },
  TSX: { fullName: "Toronto Stock Exchange", shortName: "TSX", jurisdiction: "Canada", countryCode: "CA", region: "Americas", assetClass: "Equities", timeZone: "Canada/Eastern" },
  LSE: { fullName: "London Stock Exchange", shortName: "LSE", jurisdiction: "United Kingdom", countryCode: "GB", region: "Europe", assetClass: "Equities", timeZone: "Europe/London" },
  XETR: { fullName: "Deutsche Börse Xetra", shortName: "Xetra", jurisdiction: "Germany", countryCode: "DE", region: "Europe", assetClass: "Equities", timeZone: "Europe/Berlin" },
  XPAR: { fullName: "Euronext Paris", shortName: "Euronext Paris", jurisdiction: "France", countryCode: "FR", region: "Europe", assetClass: "Equities", timeZone: "Europe/Paris" },
  SIX: { fullName: "SIX Swiss Exchange", shortName: "SIX", jurisdiction: "Switzerland", countryCode: "CH", region: "Europe", assetClass: "Equities", timeZone: "Europe/Zurich" },
  JPX: { fullName: "Tokyo Stock Exchange (Japan Exchange Group)", shortName: "JPX", jurisdiction: "Japan", countryCode: "JP", region: "Asia-Pacific", assetClass: "Equities", timeZone: "Asia/Tokyo" },
  HKEX: { fullName: "Hong Kong Exchanges and Clearing", shortName: "HKEX", jurisdiction: "Hong Kong", countryCode: "HK", region: "Asia-Pacific", assetClass: "Equities", timeZone: "Asia/Hong_Kong" },
  SSE: { fullName: "Shanghai Stock Exchange", shortName: "SSE", jurisdiction: "China", countryCode: "CN", region: "Asia-Pacific", assetClass: "Equities", timeZone: "Asia/Shanghai" },
  XKRX: { fullName: "Korea Exchange", shortName: "KRX", jurisdiction: "South Korea", countryCode: "KR", region: "Asia-Pacific", assetClass: "Equities", timeZone: "Asia/Seoul" },
  XTAI: { fullName: "Taiwan Stock Exchange", shortName: "TWSE", jurisdiction: "Taiwan", countryCode: "TW", region: "Asia-Pacific", assetClass: "Equities", timeZone: "Asia/Taipei" },
  NSE: { fullName: "National Stock Exchange of India", shortName: "NSE", jurisdiction: "India", countryCode: "IN", region: "Asia-Pacific", assetClass: "Equities", timeZone: "Asia/Calcutta" },
  XSES: { fullName: "Singapore Exchange", shortName: "SGX", jurisdiction: "Singapore", countryCode: "SG", region: "Asia-Pacific", assetClass: "Equities", timeZone: "Asia/Singapore" },
  ASX: { fullName: "Australian Securities Exchange", shortName: "ASX", jurisdiction: "Australia", countryCode: "AU", region: "Asia-Pacific", assetClass: "Equities", timeZone: "Australia/Sydney" },
  B3: { fullName: "B3 S.A. – Brasil, Bolsa, Balcão", shortName: "B3", jurisdiction: "Brazil", countryCode: "BR", region: "Americas", assetClass: "Equities", timeZone: "America/Sao_Paulo" },
  XSAU: { fullName: "Saudi Exchange", shortName: "Saudi Exchange", jurisdiction: "Saudi Arabia", countryCode: "SA", region: "Middle East & Africa", assetClass: "Equities", timeZone: "Asia/Riyadh" },
} as const

export type MarketCalendarId = keyof typeof MARKET_METADATA
export type MarketRegion = (typeof MARKET_METADATA)[MarketCalendarId]["region"]
export type MarketMeta = (typeof MARKET_METADATA)[MarketCalendarId]

export const MARKET_REGIONS: readonly MarketRegion[] = ["Americas", "Europe", "Asia-Pacific", "Middle East & Africa"]
