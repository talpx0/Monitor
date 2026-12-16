const exchangePrefixes: Record<string, string> = {
  CBOE: "CBOE",
  CBOEBZX: "CBOE",
  CBOEEXCHANGE: "CBOE",
  NYSE: "NYSE",
  NEWYORKSTOCKEXCHANGE: "NYSE",
  NASDAQ: "NASDAQ",
  NASDAQGS: "NASDAQ",
  NASDAQGM: "NASDAQ",
  NASDAQCM: "NASDAQ",
  NASDAQSTOCKMARKET: "NASDAQ",
  NASDAQGLOBALSELECTMARKET: "NASDAQ",
  NASDAQGLOBALMARKET: "NASDAQ",
  NASDAQCAPITALMARKET: "NASDAQ",
  AMEX: "AMEX",
  NYSEAMERICAN: "AMEX",
  AMERICANSTOCKEXCHANGE: "AMEX",
  ARCA: "AMEX",
  NYSEARCA: "AMEX",
  OTC: "OTC",
  OTCMARKETS: "OTC",
  TXSE: "TXSE",
}

/** Resolves an earnings ticker to the exchange-qualified symbol TradingView accepts. */
export function resolveTradingViewSymbol(
  ticker: string,
  listingExchange?: string | null
) {
  const normalized = ticker.trim().toUpperCase()
  if (!normalized) return ""

  // Preserve symbols that already include an explicit exchange from the source data.
  if (normalized.includes(":")) return normalized

  const explicitExchange = listingExchange?.trim()
  if (explicitExchange) {
    const exchangeKey = explicitExchange.toUpperCase().replace(/[^A-Z0-9]/g, "")
    const prefix =
      exchangePrefixes[exchangeKey] ??
      (exchangeKey.includes("NASDAQ")
        ? "NASDAQ"
        : exchangeKey.includes("NYSE")
          ? "NYSE"
          : exchangeKey.includes("OTC")
            ? "OTC"
            : undefined)
    // An exchange supplied by the source data is authoritative. Normalize common
    // descriptive labels such as "Nasdaq Stock Market" to TradingView prefixes.
    if (prefix) return `${prefix}:${normalized}`
    if (/^[A-Z0-9_-]{1,16}$/.test(explicitExchange.toUpperCase())) {
      return `${explicitExchange.toUpperCase()}:${normalized}`
    }
    return normalized
  }

  // If the source has no exchange column/value, use the requested priority
  // default so TradingView receives a qualified symbol. Explicit source values
  // above always take precedence.
  return `NASDAQ:${normalized}`
}

export function tradingViewSymbolUrl(
  ticker: string,
  listingExchange?: string | null
) {
  const symbolPath = resolveTradingViewSymbol(ticker, listingExchange).replace(
    ":",
    "-"
  )
  return `https://www.tradingview.com/symbols/${encodeURIComponent(symbolPath)}/`
}
