"use client"

import { useEffect, useRef } from "react"

type Props = { ticker: string; exchange: string | null }

export function TradingViewHoverChart({ ticker, exchange }: Props) {
  const rootRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const root = rootRef.current
    if (!root || !ticker) return

    const symbol = toTradingViewSymbol(ticker, exchange)
    const container = document.createElement("div")
    container.className = "tradingview-widget-container h-full w-full overflow-hidden rounded-lg"
    const widget = document.createElement("div")
    widget.className = "tradingview-widget-container__widget h-full w-full"
    container.append(widget)

    const script = document.createElement("script")
    script.type = "text/javascript"
    script.async = true
    script.src = "https://s3.tradingview.com/external-embedding/embed-widget-symbol-overview.js"
    script.textContent = JSON.stringify({
      lineWidth: 2,
      lineType: 0,
      chartType: "candlesticks",
      showVolume: true,
      fontColor: "#a8a8a8",
      gridLineColor: "rgba(255,255,255,0.06)",
      backgroundColor: "#212121",
      volumeUpColor: "rgba(34,171,148,0.45)",
      volumeDownColor: "rgba(247,82,95,0.45)",
      upColor: "#22ab94",
      downColor: "#f7525f",
      borderUpColor: "#22ab94",
      borderDownColor: "#f7525f",
      wickUpColor: "#22ab94",
      wickDownColor: "#f7525f",
      colorTheme: "dark",
      isTransparent: true,
      locale: "en",
      chartOnly: true,
      scalePosition: "right",
      scaleMode: "Normal",
      fontFamily: "-apple-system, BlinkMacSystemFont, Trebuchet MS, Roboto, Ubuntu, sans-serif",
      valuesTracking: "1",
      changeMode: "price-and-percent",
      symbols: [[`${symbol}|1D`]],
      dateRanges: ["1d|1", "1m|30", "3m|60", "12m|1D"],
      fontSize: "10",
      headerFontSize: "small",
      autosize: true,
      width: "100%",
      height: "100%",
      noTimeScale: false,
      hideDateRanges: false,
    })
    container.append(script)
    root.replaceChildren(container)

    return () => root.replaceChildren()
  }, [ticker, exchange])

  return <div ref={rootRef} className="h-65 w-full" aria-label={`${ticker} TradingView chart`} />
}

function toTradingViewSymbol(ticker: string, exchange: string | null) {
  const normalized = ticker.trim().toUpperCase()
  if (normalized.includes(":")) return normalized
  const normalizedExchange = exchange?.trim().toUpperCase()
  const exchangePrefix = normalizedExchange === "NASDAQ" || normalizedExchange === "NYSE" || normalizedExchange === "AMEX" || normalizedExchange === "OTC"
    ? normalizedExchange
    : normalizedExchange === "ARCA"
      ? "AMEX"
      : null
  return exchangePrefix ? `${exchangePrefix}:${normalized}` : normalized
}
