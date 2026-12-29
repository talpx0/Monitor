"use client"

import * as echarts from "echarts/core"
import { TreemapChart } from "echarts/charts"
import { TooltipComponent } from "echarts/components"
import { CanvasRenderer } from "echarts/renderers"
import type { EChartsCoreOption, EChartsType, ECElementEvent } from "echarts/core"
import { RefreshCwIcon } from "lucide-react"
import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent } from "react"

import { Button } from "@/components/ui/button"
import { HeaderPortal } from "@/kit/shell/header-portal"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { HoverCard, HoverCardContent, HoverCardTrigger } from "@/components/ui/hover-card"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"

import { averageReturn, MARKET_PERIODS, type MarketPeriod, type WatchlistCategory, type WatchlistResponse, type WatchlistStock } from "./types"

echarts.use([TreemapChart, TooltipComponent, CanvasRenderer])

type ThemeTile = { name: string; value: number; averageReturn: number | null; stocks: WatchlistStock[]; itemStyle: { color: string } }
type ThemeGroup = { name: string; value: number; children: ThemeTile[] }
type StockTile = { name: string; ticker: string; companyName: string; value: number; change: number | null; itemStyle: { color: string } }
type ThemeStockGroup = { name: string; value: number; children: StockTile[] }
type ActiveTheme = { theme: ThemeTile; x: number; y: number }
type Weighting = "equal" | "marketCap" | "dollarVolume"

export function WatchlistTreemap() {
  const chartRootRef = useRef<HTMLDivElement>(null)
  const chartRef = useRef<EChartsType | null>(null)
  const activeRef = useRef<ActiveTheme | null>(null)
  const pointerRef = useRef({ x: 16, y: 16 })
  const showTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const closeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const insideChartRef = useRef(false)
  const insidePopupRef = useRef(false)
  const refreshInFlightRef = useRef(false)
  const hasPayloadRef = useRef(false)
  const [payload, setPayload] = useState<WatchlistResponse | null>(null)
  const [period, setPeriod] = useState<MarketPeriod>("1D")
  const [weighting, setWeighting] = useState<Weighting>("equal")
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [error, setError] = useState("")
  const [activeTheme, setActiveTheme] = useState<ActiveTheme | null>(null)
  const [drilledCategory, setDrilledCategory] = useState<ThemeGroup | null>(null)
  const [dark, setDark] = useState(false)
  const [surfaceColor, setSurfaceColor] = useState("#212121")

  const refresh = useCallback(async () => {
    if (refreshInFlightRef.current) return
    refreshInFlightRef.current = true
    setLoading(!hasPayloadRef.current)
    setRefreshing(hasPayloadRef.current)
    setError("")
    try {
      const response = await fetch("/api/watchlist", { cache: "no-store" })
      const next = await response.json() as WatchlistResponse
      if (!response.ok) throw new Error(next.error || "Unable to load watchlist.")
      hasPayloadRef.current = true
      setPayload(next)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to load watchlist.")
    } finally {
      setLoading(false)
      setRefreshing(false)
      refreshInFlightRef.current = false
    }
  }, [])

  useEffect(() => { void refresh() }, [refresh])

  useEffect(() => {
    const refreshWhenVisible = () => {
      if (document.visibilityState === "visible") void refresh()
    }
    const interval = window.setInterval(refreshWhenVisible, 60_000)
    document.addEventListener("visibilitychange", refreshWhenVisible)
    return () => {
      window.clearInterval(interval)
      document.removeEventListener("visibilitychange", refreshWhenVisible)
    }
  }, [refresh])

  useEffect(() => {
    const updateTheme = () => {
      setDark(document.documentElement.classList.contains("dark"))
      const pageSurface = document.querySelector("main") ?? document.body
      setSurfaceColor(getComputedStyle(pageSurface).backgroundColor)
    }
    updateTheme()
    const observer = new MutationObserver(updateTheme)
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] })
    return () => observer.disconnect()
  }, [])

  useEffect(() => {
    const element = chartRootRef.current
    if (!element) return
    const chart = echarts.init(element, undefined, { renderer: "canvas" })
    chartRef.current = chart
    const resizeObserver = new ResizeObserver(() => chart.resize())
    resizeObserver.observe(element)
    const handleThemeHover = (event: ECElementEvent) => {
      const theme = event.data as ThemeTile | undefined
      if (!theme?.stocks?.length) return
      clearTimer(closeTimerRef.current ?? undefined)
      activeRef.current = { theme, ...pointerRef.current }
      clearTimer(showTimerRef.current ?? undefined)
      showTimerRef.current = setTimeout(() => setActiveTheme(activeRef.current), 120)
    }
    const handleCategoryClick = (event: ECElementEvent) => {
      const category = event.data as ThemeGroup | undefined
      if (category?.name && category.children?.some((child) => "stocks" in child)) {
        closePopup()
        setDrilledCategory(category as ThemeGroup)
      }
    }
    chart.on("mouseover", handleThemeHover)
    chart.on("click", handleCategoryClick)
    return () => {
      chart.off("mouseover", handleThemeHover)
      chart.off("click", handleCategoryClick)
      resizeObserver.disconnect()
      clearTimer(showTimerRef.current ?? undefined)
      clearTimer(closeTimerRef.current ?? undefined)
      chart.dispose()
      chartRef.current = null
    }
  }, [])

  const treeData = useMemo(() => buildTree(payload?.categories ?? [], period, weighting, dark, surfaceColor), [dark, payload, period, surfaceColor, weighting])
  const detailTreeData = useMemo(
    () => drilledCategory ? buildCategoryDetailTree(drilledCategory, period, weighting, dark, surfaceColor) : [],
    [dark, drilledCategory, period, surfaceColor, weighting]
  )

  useEffect(() => {
    const chart = chartRef.current
    if (!chart) return
    chart.setOption(drilledCategory
      ? buildDetailOption(detailTreeData, dark, surfaceColor)
      : buildOption(treeData, dark, surfaceColor), { notMerge: true })
  }, [dark, detailTreeData, drilledCategory, surfaceColor, treeData])

  const categories = payload?.categories ?? []
  const supportedPeriods = new Set(payload?.availablePeriods ?? [])

  useEffect(() => {
    if (!payload || supportedPeriods.has(period)) return
    const firstPeriod = MARKET_PERIODS.find((item) => supportedPeriods.has(item))
    if (firstPeriod) setPeriod(firstPeriod)
  }, [payload, period])

  function trackPointer(event: PointerEvent<HTMLDivElement>) {
    const bounds = event.currentTarget.getBoundingClientRect()
    pointerRef.current = { x: event.clientX - bounds.left, y: event.clientY - bounds.top }
  }

  function enterChart() {
    insideChartRef.current = true
    clearTimer(closeTimerRef.current ?? undefined)
  }

  function leaveChart() {
    insideChartRef.current = false
    clearTimer(showTimerRef.current ?? undefined)
    scheduleClose()
  }

  function scheduleClose() {
    clearTimer(closeTimerRef.current ?? undefined)
    closeTimerRef.current = setTimeout(() => {
      if (!insideChartRef.current && !insidePopupRef.current) closePopup()
    }, 240)
  }

  function closePopup() {
    clearTimer(showTimerRef.current ?? undefined)
    clearTimer(closeTimerRef.current ?? undefined)
    activeRef.current = null
    setActiveTheme(null)
  }

  return (
    <div className="flex min-w-0 flex-1 flex-col gap-2 overflow-x-clip">
      <HeaderPortal>
        <Tooltip>
          <TooltipTrigger render={<Button variant="outline" size="icon" aria-label="Refresh watchlist" onClick={() => void refresh()} disabled={refreshing} className="size-7 sm:size-8" />}>
            <RefreshCwIcon className={refreshing || loading ? "animate-spin" : ""} />
          </TooltipTrigger>
          <TooltipContent>Refresh market data</TooltipContent>
        </Tooltip>
      </HeaderPortal>

      <div className="flex min-w-0 flex-wrap items-center gap-1 overflow-x-auto pb-1 sm:gap-2">
        {drilledCategory && <>
          <Button type="button" variant="outline" size="sm" className="shrink-0" onClick={() => { closePopup(); setDrilledCategory(null) }}>
            ← Back
          </Button>
          <span className="shrink-0 text-sm font-medium">{drilledCategory.name}</span>
        </>}

          <div className="ms-auto flex shrink-0 items-center gap-1 sm:gap-2">
        <ToggleGroup
          aria-label="Tile weighting"
          value={[weighting]}
          onValueChange={(value) => value[0] && setWeighting(value[0] as Weighting)}
          variant="default"
          spacing={0}
          className="shrink-0 bg-muted p-0.75 text-muted-foreground"
        >
          <ToggleGroupItem value="equal" className="rounded-md! border-transparent px-1 py-0.5 text-xs text-foreground/60 sm:px-1.5 sm:text-sm aria-pressed:bg-card aria-pressed:text-foreground aria-pressed:shadow-sm data-pressed:bg-card data-pressed:text-foreground data-pressed:shadow-sm">Equal</ToggleGroupItem>
          <ToggleGroupItem value="marketCap" className="rounded-md! border-transparent px-1 py-0.5 text-xs text-foreground/60 sm:px-1.5 sm:text-sm aria-pressed:bg-card aria-pressed:text-foreground aria-pressed:shadow-sm data-pressed:bg-card data-pressed:text-foreground data-pressed:shadow-sm">Market cap</ToggleGroupItem>
          <ToggleGroupItem value="dollarVolume" className="rounded-md! border-transparent px-1 py-0.5 text-xs text-foreground/60 sm:px-1.5 sm:text-sm aria-pressed:bg-card aria-pressed:text-foreground aria-pressed:shadow-sm data-pressed:bg-card data-pressed:text-foreground data-pressed:shadow-sm">Dollar volume</ToggleGroupItem>
        </ToggleGroup>

        <ToggleGroup
          aria-label="Performance period"
          value={[period]}
          onValueChange={(value) => value[0] && setPeriod(value[0] as MarketPeriod)}
          variant="default"
          spacing={0}
          className="shrink-0 bg-muted p-0.75 text-muted-foreground"
        >
          {MARKET_PERIODS.map((item) => (
            <ToggleGroupItem key={item} value={item} disabled={!payload || !supportedPeriods.has(item)} className="rounded-md! border-transparent px-1 py-0.5 text-xs text-foreground/60 sm:px-1.5 sm:text-sm aria-pressed:bg-card aria-pressed:text-foreground aria-pressed:shadow-sm data-pressed:bg-card data-pressed:text-foreground data-pressed:shadow-sm">
              {item}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>

        <span className={error && payload ? "max-w-64 truncate text-xs text-destructive" : "sr-only"} role="status" aria-live="polite">{error}</span>
          </div>
      </div>

      <div className="relative min-h-[min(72vh,760px)] min-w-0 flex-1 overflow-hidden" onPointerEnter={enterChart} onPointerMove={trackPointer} onPointerLeave={leaveChart}>
        <div ref={chartRootRef} className="absolute inset-0 size-full" aria-label="Stock market treemap" role="img" />
        {error && !payload && <div className="absolute inset-0 grid place-items-center px-4 text-center text-sm text-muted-foreground">{error}</div>}
        {!loading && payload && categories.length === 0 && <div className="absolute inset-0 grid place-items-center text-sm text-muted-foreground">No tickers in the Watchlist sheet</div>}

        <HoverCard open={Boolean(activeTheme)} onOpenChange={(open) => { if (!open) closePopup() }}>
          <HoverCardTrigger render={<button type="button" tabIndex={-1} aria-hidden="true" className="pointer-events-none absolute size-px opacity-0" style={{ left: activeTheme?.x ?? -1, top: activeTheme?.y ?? -1 }} />} />
          {activeTheme && <HoverCardContent side="right" align="start" sideOffset={10} className="panel-scroll-area max-h-[min(70vh,520px)] w-[min(360px,calc(100vw-2rem))] overflow-y-auto rounded-xl p-3 motion-safe:duration-200 motion-safe:ease-out" onPointerEnter={() => { insidePopupRef.current = true; clearTimer(closeTimerRef.current ?? undefined) }} onPointerLeave={() => { insidePopupRef.current = false; scheduleClose() }}>
            <div className="mb-2 flex items-baseline justify-between gap-3 border-b pb-2">
              <h3 className="truncate text-sm font-semibold">{activeTheme.theme.name}</h3>
              <span className="shrink-0 font-mono text-xs tabular-nums text-muted-foreground">
                {activeTheme.theme.averageReturn == null ? "—" : `${activeTheme.theme.averageReturn > 0 ? "+" : ""}${activeTheme.theme.averageReturn.toFixed(2)}% avg`}
              </span>
            </div>
            <ul className="space-y-1">
              {activeTheme.theme.stocks.map((stock) => {
                const change = stock.changes[period]
                return <li key={stock.ticker} className="flex items-center justify-between gap-3 rounded-md px-2 py-1.5 text-sm hover:bg-muted/60">
                  <span className="min-w-0 truncate"><span className="font-semibold">{stock.ticker}</span><span className="ms-2 text-muted-foreground">{stock.companyName}</span></span>
                  <span className={`shrink-0 font-mono text-xs tabular-nums ${change == null ? "text-muted-foreground" : change > 0 ? "text-success" : change < 0 ? "text-destructive" : "text-muted-foreground"}`}>
                    {change == null ? "—" : `${change > 0 ? "+" : ""}${change.toFixed(2)}%`}
                  </span>
                </li>
              })}
            </ul>
          </HoverCardContent>}
        </HoverCard>
      </div>
      <div aria-label="Daily performance color scale" className="flex flex-wrap items-center justify-center gap-x-2 gap-y-1 pt-1 text-xs text-muted-foreground">
        <span>−5%</span>
        <span aria-hidden="true" className="h-2.5 w-28 rounded-full" style={{ background: dark
          ? "linear-gradient(90deg, #4a1010 0%, #783232 30%, #393940 50%, #195322 70%, #0d3b16 100%)"
          : "linear-gradient(90deg, #f4c7c3 0%, #fce8e6 30%, #dadce0 50%, #e6f4ea 70%, #a8dab5 100%)" }} />
        <span>0%</span>
        <span>+5%+</span>
        <span className="ms-2">Daily change</span>
      </div>
    </div>
  )
}

function buildTree(categories: WatchlistCategory[], period: MarketPeriod, weighting: Weighting, dark: boolean, surfaceColor: string): ThemeGroup[] {
  return categories.map((category) => {
    const children = category.subcategories.map((subcategory) => {
      const value = subcategory.stocks.reduce((total, stock) => {
      const weightedValue = weighting === "marketCap"
        ? stock.marketCap
        : weighting === "dollarVolume" && stock.price != null && stock.volume != null
          ? stock.price * stock.volume
          : null
      // Keep themes visible when weighting data is missing; each missing ticker contributes one unit.
      return total + (weighting === "equal" ? 1 : Math.max(weightedValue ?? 1, 1))
      }, 0)
      const average = averageReturn(subcategory.stocks, period)
      return {
        name: subcategory.name,
        value,
        averageReturn: average,
        stocks: subcategory.stocks,
        itemStyle: { color: tileColor(average, dark, surfaceColor) },
      }
    })
    return {
      name: category.name,
      value: children.reduce((total, child) => total + child.value, 0),
      children,
    }
  })
}

function buildCategoryDetailTree(category: ThemeGroup, period: MarketPeriod, weighting: Weighting, dark: boolean, surfaceColor: string): ThemeStockGroup[] {
  return category.children.map((theme) => {
    const children = theme.stocks.map((stock): StockTile => {
      const weightedValue = weighting === "marketCap"
        ? stock.marketCap
        : weighting === "dollarVolume" && stock.price != null && stock.volume != null
          ? stock.price * stock.volume
          : null
      const change = stock.changes[period]
      return {
        name: stock.ticker,
        ticker: stock.ticker,
        companyName: stock.companyName,
        value: weighting === "equal" ? 1 : Math.max(weightedValue ?? 1, 1),
        change,
        itemStyle: { color: tileColor(change, dark, surfaceColor) },
      }
    })
    return { name: theme.name, value: children.reduce((total, stock) => total + stock.value, 0), children }
  })
}

function buildDetailOption(data: ThemeStockGroup[], dark: boolean, surfaceColor: string): EChartsCoreOption {
  const foreground = dark ? "#f1f3f4" : "#202124"
  const muted = dark ? "rgba(255,255,255,0.68)" : "#5f6368"
  return {
    backgroundColor: "transparent",
    animationDurationUpdate: 250,
    tooltip: { show: false },
    series: [{
      type: "treemap",
      left: 0,
      right: 0,
      top: 0,
      bottom: 0,
      data,
      roam: false,
      nodeClick: false,
      breadcrumb: { show: false },
      squareRatio: 1.05,
      visibleMin: 1,
      childrenVisibleMin: 1,
      sort: "desc",
      upperLabel: { show: true, height: 22, color: muted, fontSize: 12, fontWeight: 700, padding: [2, 4] },
      itemStyle: { borderColor: surfaceColor, borderWidth: 1, gapWidth: 3, borderRadius: 8 },
      levels: [
        { itemStyle: { borderWidth: 0, gapWidth: 4, borderColor: surfaceColor } },
        { itemStyle: { borderWidth: 0, gapWidth: 4, borderColor: surfaceColor, borderRadius: 8 }, label: { show: false } },
        {
          itemStyle: { borderWidth: 0, gapWidth: 3, borderColor: surfaceColor, borderRadius: 8 },
          label: {
            show: true,
            position: "insideTopLeft",
            padding: [5, 6],
            overflow: "truncate",
            formatter: (params: { data?: StockTile }) => {
              const stock = params.data
              if (!stock) return ""
              const change = stock.change == null ? "—" : `${stock.change > 0 ? "+" : ""}${stock.change.toFixed(2)}%`
              return `{ticker|${stock.ticker}}\n{return|${change}}`
            },
            rich: {
              ticker: { color: foreground, fontSize: 14, fontWeight: 700, lineHeight: 18 },
              return: { color: muted, fontSize: 11, fontWeight: 600, lineHeight: 15 },
            },
          },
        },
      ],
    }],
  }
}

function buildOption(data: ReturnType<typeof buildTree>, dark: boolean, surfaceColor: string): EChartsCoreOption {
  const foreground = dark ? "#f1f3f4" : "#202124"
  const muted = dark ? "rgba(255,255,255,0.68)" : "#5f6368"
  const border = surfaceColor
  return {
    backgroundColor: "transparent",
    animationDurationUpdate: 200,
    tooltip: { show: false },
    series: [{
      type: "treemap",
      left: 0,
      right: 0,
      top: 0,
      bottom: 0,
      data,
      roam: false,
      nodeClick: false,
      breadcrumb: { show: false },
      squareRatio: 1.05,
      visibleMin: 1,
      childrenVisibleMin: 1,
      sort: "desc",
      label: { show: true, position: "insideTopLeft", padding: [8, 9], overflow: "truncate" },
      upperLabel: { show: false },
      itemStyle: { borderColor: border, borderWidth: 1, gapWidth: 3, borderRadius: 10 },
      levels: [
        { itemStyle: { borderWidth: 0, gapWidth: 4, borderColor: border } },
        {
          itemStyle: { borderWidth: 0, gapWidth: 4, borderColor: border, borderRadius: 10 },
          label: { show: false },
          upperLabel: { show: true, height: 22, color: muted, fontSize: 12, fontWeight: 700, padding: [2, 4] },
        },
        {
          itemStyle: { borderWidth: 0, gapWidth: 3, borderColor: border, borderRadius: 10 },
          label: {
            show: true,
            position: "insideTopLeft",
            padding: [8, 9],
            overflow: "truncate",
            formatter: (params: { data?: ThemeTile }) => {
              const theme = params.data
              if (!theme) return ""
              const average = theme.averageReturn
              const returnLabel = average == null ? "—" : `${average > 0 ? "+" : ""}${average.toFixed(2)}% avg`
              return `{theme|${theme.name}}\n{average|${returnLabel}}`
            },
            rich: {
              theme: { color: foreground, fontSize: 15, fontWeight: 700, lineHeight: 20 },
              average: { color: muted, fontSize: 12, fontWeight: 700, lineHeight: 16 },
            },
          },
        },
      ],
      emphasis: {
        focus: "none",
        itemStyle: {
          opacity: 0.9,
          borderColor: dark ? "rgba(255,255,255,0.18)" : "rgba(32,33,36,0.16)",
          borderWidth: 1,
        },
      },
    }],
  }
}

function tileColor(change: number | null, dark: boolean, surfaceColor: string) {
  if (change == null) return surfaceColor
  if (change >= 5) return dark ? "#0d3b16" : "#a8dab5"
  if (change >= 2) return dark ? "#12491d" : "#ceead6"
  if (change > 0) return dark ? "#195322" : "#e6f4ea"
  if (change <= -5) return dark ? "#4a1010" : "#f4c7c3"
  if (change <= -2) return dark ? "#601d1d" : "#f6d2cf"
  if (change < 0) return dark ? "#783232" : "#fce8e6"
  return surfaceColor
}

function clearTimer(timer: ReturnType<typeof setTimeout> | undefined) {
  if (timer != null) window.clearTimeout(timer)
}
