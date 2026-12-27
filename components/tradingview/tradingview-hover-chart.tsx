"use client"

import { useEffect, useRef } from "react"

type Props = {
  ticker: string
  exchange: string | null
  theme?: "light" | "dark"
  className?: string
}

const symbolOverviewScriptUrl =
  "https://widgets.tradingview-widget.com/w/en/tv-symbol-overview-chart.js"
let symbolOverviewScriptPromise: Promise<void> | undefined

export function TradingViewHoverChart({ ticker, exchange, theme = "dark", className = "h-65 w-full" }: Props) {
  const rootRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const root = rootRef.current
    if (!root || !ticker) return

    const symbol = toTradingViewSymbol(ticker, exchange)
    root.style.colorScheme = theme
    root.style.backgroundColor = "transparent"
    let cancelled = false

    void loadSymbolOverviewScript()
      .then(() => {
        if (cancelled) return

        const chart = document.createElement("tv-symbol-overview-chart")
        chart.setAttribute("symbol", symbol)
        chart.setAttribute("sections", "header,chart,key-stats,performance")
        chart.setAttribute("hide-section-titles", "")
        chart.setAttribute("chart-type", "candles")
        chart.setAttribute("time-frame", "1M")
        chart.setAttribute("transparent", "")
        chart.setAttribute("data-theme", theme)
        chart.style.display = "block"
        chart.style.width = "100%"
        chart.style.height = "100%"
        chart.style.backgroundColor = "transparent"
        root.replaceChildren(chart)
      })
      .catch(() => {
        if (!cancelled) root.replaceChildren()
      })

    return () => {
      cancelled = true
      root.replaceChildren()
    }
  }, [ticker, exchange, theme])

  return <div ref={rootRef} className={`${className} bg-transparent`} aria-label={`${ticker} TradingView chart`} />
}

function loadSymbolOverviewScript() {
  if (!symbolOverviewScriptPromise) {
    symbolOverviewScriptPromise = new Promise<void>((resolve, reject) => {
      if (customElements.get("tv-symbol-overview-chart")) {
        resolve()
        return
      }

      const existing = document.querySelector<HTMLScriptElement>(
        `script[src="${symbolOverviewScriptUrl}"]`,
      )
      if (existing) {
        existing.addEventListener("load", () => resolve(), { once: true })
        existing.addEventListener("error", () => reject(new Error("TradingView chart failed to load.")), { once: true })
        return
      }

      const script = document.createElement("script")
      script.type = "module"
      script.src = symbolOverviewScriptUrl
      script.addEventListener("load", () => resolve(), { once: true })
      script.addEventListener("error", () => reject(new Error("TradingView chart failed to load.")), { once: true })
      document.head.append(script)
    })
  }

  return symbolOverviewScriptPromise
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
