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

const newsFeedScriptUrl =
  "https://widgets.tradingview-widget.com/w/en/tv-news-feed.js"
let newsFeedScriptPromise: Promise<void> | undefined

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
    const news = document.createElement("tv-news-feed")
    news.setAttribute("symbol", symbol)
    news.setAttribute("news-type", "all")
    news.setAttribute("data-theme", "auto")
    news.setAttribute("data-bg-color", "transparent,transparent")
    news.setAttribute("data-bg-secondary-color", "transparent,transparent")
    news.style.setProperty("--tv-widget-background-color", widgetBackground)
    news.className = "block w-full"
    news.style.width = "100%"
    news.style.height = "auto"
    news.style.borderRadius = "12px"
    news.style.overflow = "visible"
    news.style.backgroundColor = "transparent"
    widgets.append(news)
    void loadNewsFeedScript().catch(() => undefined)

    return () => widgets.replaceChildren()
  }, [normalizedTicker, exchange, theme])

  return (
    <div
      ref={rootRef}
      className={`${className ?? ""} bg-transparent`}
      data-tradingview-ticker={normalizedTicker}
    >
      <div className="chart-panel-scroll min-h-0 min-w-0 overflow-x-hidden overflow-y-auto overscroll-contain md:col-start-1 md:row-start-1">
        <TradingViewHoverChart ticker={ticker} exchange={exchange ?? null} theme={theme} className="h-full min-h-110 w-full" />
      </div>
      <div className="news-feed-panel-scroll min-h-0 min-w-0 overflow-y-auto overscroll-contain md:col-start-2 md:row-start-1">
        <div ref={widgetsRef} />
      </div>
    </div>
  )
}

function loadNewsFeedScript() {
  if (!newsFeedScriptPromise) {
    newsFeedScriptPromise = loadTradingViewModule(
      newsFeedScriptUrl,
      "tv-news-feed"
    )
  }

  return newsFeedScriptPromise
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
