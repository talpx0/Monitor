"use client"

import { useEffect, useRef } from "react"

import { TradingViewHoverChart } from "./tradingview-hover-chart"
import { resolveTradingViewSymbol } from "./ticker-exchanges"

type TradingViewTheme = "light" | "dark"

type TradingViewCompanyWidgetsProps = {
  ticker: string
  exchange?: string | null
  theme: TradingViewTheme
  className?: string
}

const fundamentalDataScriptUrl =
  "https://widgets.tradingview-widget.com/w/en/tv-fundamental-data.js"
let fundamentalDataScriptPromise: Promise<void> | undefined

export function TradingViewCompanyWidgets({
  ticker,
  exchange,
  theme,
  className,
}: TradingViewCompanyWidgetsProps) {
  const rootRef = useRef<HTMLDivElement>(null)
  const widgetsRef = useRef<HTMLDivElement>(null)
  const normalizedTicker = ticker.trim().toUpperCase()

  useEffect(() => {
    const root = rootRef.current
    const widgets = widgetsRef.current
    if (!root || !widgets || !normalizedTicker) return

    const symbol = resolveTradingViewSymbol(normalizedTicker, exchange)
    widgets.replaceChildren()
    root.style.width = "100%"
    root.style.backgroundColor = "transparent"
    root.style.colorScheme = theme
    const widgetBackground = "transparent"
    root.style.setProperty("--tv-widget-background-color", widgetBackground)
    const fundamentalData = document.createElement("tv-fundamental-data")
    fundamentalData.setAttribute("symbol", symbol)
    fundamentalData.setAttribute("transparent", "")
    fundamentalData.className = "block w-full"
    fundamentalData.style.width = "100%"
    fundamentalData.style.backgroundColor = "transparent"
    widgets.append(fundamentalData)
    void loadFundamentalDataScript().catch(() => undefined)

    return () => widgets.replaceChildren()
  }, [normalizedTicker, exchange, theme])

  return (
    <div
      ref={rootRef}
      className={`${className ?? ""} bg-transparent`}
      data-tradingview-ticker={normalizedTicker}
    >
      <div className="min-h-0 min-w-0 overflow-x-hidden md:col-start-1 md:row-start-1">
        <TradingViewHoverChart ticker={ticker} exchange={exchange ?? null} theme={theme} className="h-full min-h-0 w-full" />
      </div>
      <div className="panel-scroll-area min-h-0 min-w-0 overflow-y-auto overscroll-contain md:col-start-2 md:row-start-1">
        <div ref={widgetsRef} />
      </div>
    </div>
  )
}

function loadFundamentalDataScript() {
  if (!fundamentalDataScriptPromise) {
    fundamentalDataScriptPromise = loadTradingViewModule(
      fundamentalDataScriptUrl,
      "tv-fundamental-data"
    )
  }

  return fundamentalDataScriptPromise
}

function loadTradingViewModule(scriptUrl: string, customElementName: string) {
  return new Promise<void>((resolve, reject) => {
    if (customElements.get(customElementName)) {
      resolve()
      return
    }

    const existing = document.querySelector<HTMLScriptElement>(
      `script[src="${scriptUrl}"]`
    )
    if (existing) {
      existing.addEventListener("load", () => resolve(), { once: true })
      existing.addEventListener(
        "error",
        () =>
          reject(new Error(`TradingView ${customElementName} failed to load.`)),
        { once: true }
      )
      return
    }

    const script = document.createElement("script")
    script.type = "module"
    script.src = scriptUrl
    script.addEventListener("load", () => resolve(), { once: true })
    script.addEventListener(
      "error",
      () =>
        reject(new Error(`TradingView ${customElementName} failed to load.`)),
      { once: true }
    )
    document.head.append(script)
  })
}
