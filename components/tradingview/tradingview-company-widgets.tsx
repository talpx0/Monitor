"use client"

import { useEffect, useRef, useState } from "react"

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
const symbolInfoEmbedUrl =
  "https://www.tradingview-widget.com/embed-widget/symbol-info/"
const symbolOverviewEmbedUrl =
  "https://www.tradingview-widget.com/embed-widget/symbol-overview/"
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
    root.style.height = "100%"
    root.style.minHeight = "0"
    root.style.colorScheme = theme
    const widgetBackground = getTradingViewBackground(theme)
    root.style.setProperty("--tv-widget-background-color", widgetBackground)
    root.style.backgroundColor = widgetBackground
    const news = document.createElement("tv-news-feed")
    news.setAttribute("symbol", symbol)
    news.setAttribute("news-type", "all")
    news.setAttribute("theme", theme)
    news.style.setProperty("--tv-widget-background-color", widgetBackground)
    news.style.backgroundColor = widgetBackground
    news.className =
      "block min-h-44 w-full md:col-start-2 md:row-start-1 md:row-span-2"
    news.style.width = "100%"
    news.style.height = "100%"
    news.style.borderRadius = "12px"
    news.style.overflow = "hidden"
    widgets.append(news)
    void loadNewsFeedScript().catch(() => undefined)

    return () => widgets.replaceChildren()
  }, [normalizedTicker, exchange, theme])

  const symbol = resolveTradingViewSymbol(normalizedTicker, exchange)

  return (
    <div
      ref={rootRef}
      className={className}
      data-tradingview-ticker={normalizedTicker}
    >
      <TradingViewSymbolInfo
        symbol={symbol}
        theme={theme}
        height={280}
        className="h-full min-h-0 min-w-0 md:col-start-1 md:row-start-1"
      />
      <TradingViewSymbolOverview
        symbol={symbol}
        theme={theme}
        className="h-full min-h-85 min-w-0 md:col-start-1 md:row-start-2"
      />
      <div ref={widgetsRef} className="contents" />
    </div>
  )
}

function TradingViewSymbolInfo({
  symbol,
  theme,
  height,
  className,
}: {
  symbol: string
  theme: TradingViewTheme
  height: number
  className: string
}) {
  const widgetHeight = height - 20
  const src = createTradingViewEmbedUrl(symbolInfoEmbedUrl, symbol, {
    symbol,
    colorTheme: theme,
    isTransparent: false,
    locale: "en",
    width: "100%",
    height: widgetHeight,
  })

  return (
    <div
      className={`tradingview-widget-container flex h-full min-h-0 w-full min-w-0 flex-col rounded-xl ${className}`}
      style={{ border: 0 }}
    >
      <iframe
        title={`${symbol} TradingView company information`}
        src={src}
        loading="lazy"
        allowTransparency
        className="block h-full min-h-0 w-full rounded-xl border-0 bg-transparent outline-none"
      />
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

function TradingViewSymbolOverview({
  symbol,
  theme,
  className,
}: {
  symbol: string
  theme: TradingViewTheme
  className: string
}) {
  const [isLoaded, setIsLoaded] = useState(false)
  const ticker = symbol.split(":").at(-1) ?? symbol
  const src = createTradingViewEmbedUrl(symbolOverviewEmbedUrl, symbol, {
    lineWidth: 2,
    lineType: 0,
    chartType: "candlesticks",
    showVolume: true,
    fontColor: theme === "dark" ? "#a1a1aa" : "#71717a",
    gridLineColor:
      theme === "dark" ? "rgba(255,255,255,0.06)" : "rgba(46,46,46,0.06)",
    volumeUpColor: "rgba(34,171,148,0.5)",
    volumeDownColor: "rgba(247,82,95,0.5)",
    backgroundColor: getTradingViewBackground(theme),
    widgetFontColor: theme === "dark" ? "#DBDBDB" : "#131722",
    upColor: "#22ab94",
    downColor: "#f7525f",
    borderUpColor: "#22ab94",
    borderDownColor: "#f7525f",
    wickUpColor: "#22ab94",
    wickDownColor: "#f7525f",
    colorTheme: theme,
    isTransparent: false,
    locale: "en",
    chartOnly: true,
    scalePosition: "right",
    scaleMode: "Normal",
    fontFamily:
      "-apple-system, BlinkMacSystemFont, Trebuchet MS, Roboto, Ubuntu, sans-serif",
    valuesTracking: "1",
    changeMode: "price-and-percent",
    symbols: [[ticker, `${symbol}|60`]],
    dateRanges: ["3m|60", "1d|1", "1m|30", "12m|1D", "60m|1W", "all|1M"],
    fontSize: "10",
    headerFontSize: "medium",
    autosize: true,
    width: "100%",
    height: "100%",
    noTimeScale: false,
    hideDateRanges: false,
  })

  return (
    <div
      className={`tradingview-widget-container flex h-full min-h-0 w-full min-w-0 flex-col rounded-xl ${className}`}
      style={{ border: 0, backgroundColor: getTradingViewBackground(theme) }}
    >
      <iframe
        title={`${symbol} TradingView stock chart`}
        src={src}
        loading="lazy"
        allowTransparency
        onLoad={() => setIsLoaded(true)}
        className={`block h-full min-h-0 w-full rounded-xl border-0 bg-transparent outline-none transition-opacity duration-150 ${isLoaded ? "opacity-100" : "opacity-0"}`}
      />
    </div>
  )
}

function createTradingViewEmbedUrl(
  baseUrl: string,
  symbol: string,
  options: Record<string, unknown>
) {
  const url = new URL(baseUrl)
  url.searchParams.set("locale", "en")
  url.searchParams.set("symbol", symbol)
  url.hash = encodeURIComponent(JSON.stringify(options))
  return url.toString()
}

function getTradingViewBackground(theme: TradingViewTheme) {
  return theme === "dark" ? "#131313" : "#ffffff"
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
