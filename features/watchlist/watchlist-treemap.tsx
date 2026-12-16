"use client"

import * as echarts from "echarts/core"
import { TreemapChart } from "echarts/charts"
import { TooltipComponent } from "echarts/components"
import { CanvasRenderer } from "echarts/renderers"
import type { EChartsOption, EChartsType } from "echarts/core"
import { RefreshCwIcon } from "lucide-react"
import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent } from "react"

import { Button } from "@/components/ui/button"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"

import { MARKET_PERIODS, type MarketPeriod, type WatchlistCategory, type WatchlistResponse, type WatchlistStock } from "./types"
import { TradingViewCompanyCard } from "@/components/tradingview/tradingview-company-hover-card"

echarts.use([TreemapChart, TooltipComponent, CanvasRenderer])

type ActiveStock = { stock: WatchlistStock; x: number; y: number }
type TreeLeaf = WatchlistStock & { name: string; value: number; weightShare: number; changePct: number | null; itemStyle: { color: string; borderColor: string } }
type Weighting = "equal" | "marketCap" | "dollarVolume"

export function WatchlistTreemap() {
  const chartRootRef = useRef<HTMLDivElement>(null)
  const chartRef = useRef<EChartsType | null>(null)
  const activeRef = useRef<ActiveStock | null>(null)
  const pointerRef = useRef({ x: 16, y: 16 })
  const showTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const closeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const insideChartRef = useRef(false)
  const insidePopupRef = useRef(false)
  const refreshInFlightRef = useRef(false)
  const hasPayloadRef = useRef(false)
  const [payload, setPayload] = useState<WatchlistResponse | null>(null)
  const [categoryName, setCategoryName] = useState("")
  const [period, setPeriod] = useState<MarketPeriod>("1D")
  const [weighting, setWeighting] = useState<Weighting>("marketCap")
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [error, setError] = useState("")
  const [activeStock, setActiveStock] = useState<ActiveStock | null>(null)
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
      setCategoryName((current) => next.categories.some((item) => item.name === current) ? current : next.categories[0]?.name ?? "")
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
    const handleStockHover = (event: { data?: TreeLeaf }) => {
      const stock = event.data
      if (!stock?.ticker) return
      clearTimer(closeTimerRef.current ?? undefined)
      activeRef.current = { stock, ...pointerRef.current }
      clearTimer(showTimerRef.current ?? undefined)
      showTimerRef.current = setTimeout(() => setActiveStock(activeRef.current), 420)
    }
    chart.on("mouseover", handleStockHover)
    return () => {
      chart.off("mouseover", handleStockHover)
      resizeObserver.disconnect()
      clearTimer(showTimerRef.current ?? undefined)
      clearTimer(closeTimerRef.current ?? undefined)
      chart.dispose()
      chartRef.current = null
    }
  }, [])

  const selectedCategory = useMemo(
    () => payload?.categories.find((item) => item.name === categoryName),
    [categoryName, payload]
  )

  const treeData = useMemo(() => selectedCategory ? buildTree(selectedCategory, period, weighting, dark, surfaceColor) : [], [dark, period, selectedCategory, surfaceColor, weighting])

  useEffect(() => {
    const chart = chartRef.current
    if (!chart) return
    chart.setOption(buildOption(treeData, dark, surfaceColor), { notMerge: true })
  }, [dark, surfaceColor, treeData])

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
    setActiveStock(null)
  }

  return (
    <div className="flex min-w-0 flex-1 flex-col gap-2 overflow-x-clip">
      <div className="flex min-w-0 flex-nowrap items-center gap-2 overflow-x-auto pb-1">
        <Select value={categoryName} onValueChange={setCategoryName} disabled={loading || categories.length === 0}>
          <SelectTrigger aria-label="Main category" className="min-w-36 max-w-56 shrink-0 dark:bg-transparent dark:hover:bg-transparent">
            <SelectValue placeholder={loading ? "Loading" : "Category"} />
          </SelectTrigger>
          <SelectContent align="start" className="w-[min(22rem,calc(100vw-2rem))]">
            {categories.map((item) => <SelectItem key={item.name} value={item.name}>{item.name}</SelectItem>)}
          </SelectContent>
        </Select>

        <ToggleGroup
          aria-label="Tile weighting"
          value={[weighting]}
          onValueChange={(value) => value[0] && setWeighting(value[0] as Weighting)}
          variant="outline"
          spacing={0}
          className="shrink-0 bg-muted p-1"
        >
          <ToggleGroupItem value="equal" className="px-2.5 text-xs aria-pressed:bg-secondary aria-pressed:text-secondary-foreground aria-pressed:ring-2 aria-pressed:ring-primary/50 aria-pressed:shadow-sm">Equal</ToggleGroupItem>
          <ToggleGroupItem value="marketCap" className="px-2.5 text-xs aria-pressed:bg-secondary aria-pressed:text-secondary-foreground aria-pressed:ring-2 aria-pressed:ring-primary/50 aria-pressed:shadow-sm">Market cap</ToggleGroupItem>
          <ToggleGroupItem value="dollarVolume" className="px-2.5 text-xs aria-pressed:bg-secondary aria-pressed:text-secondary-foreground aria-pressed:ring-2 aria-pressed:ring-primary/50 aria-pressed:shadow-sm">Dollar volume</ToggleGroupItem>
        </ToggleGroup>

        <ToggleGroup
          aria-label="Performance period"
          value={[period]}
          onValueChange={(value) => value[0] && setPeriod(value[0] as MarketPeriod)}
          variant="outline"
          spacing={0}
          className="shrink-0 bg-muted p-1"
        >
          {MARKET_PERIODS.map((item) => (
            <ToggleGroupItem key={item} value={item} disabled={!payload || !supportedPeriods.has(item)} className="px-2.5 text-xs aria-pressed:bg-secondary aria-pressed:text-secondary-foreground aria-pressed:ring-2 aria-pressed:ring-primary/50 aria-pressed:shadow-sm">
              {item}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>

        <Tooltip>
          <TooltipTrigger render={<Button variant="outline" size="icon" aria-label="Refresh watchlist" onClick={() => void refresh()} disabled={refreshing} className="size-8" />}>
            <RefreshCwIcon className={refreshing || loading ? "animate-spin" : ""} />
          </TooltipTrigger>
          <TooltipContent>Refresh market data</TooltipContent>
        </Tooltip>
        <span className={error && payload ? "max-w-64 truncate text-xs text-destructive" : "sr-only"} role="status" aria-live="polite">{error}</span>
      </div>

      <div className="relative min-h-[min(72vh,760px)] min-w-0 flex-1 overflow-hidden" onPointerEnter={enterChart} onPointerMove={trackPointer} onPointerLeave={leaveChart}>
        <div ref={chartRootRef} className="absolute inset-0 size-full" aria-label="Stock market treemap" role="img" />
        {error && !payload && <div className="absolute inset-0 grid place-items-center px-4 text-center text-sm text-muted-foreground">{error}</div>}
        {!loading && payload && categories.length === 0 && <div className="absolute inset-0 grid place-items-center text-sm text-muted-foreground">No tickers in the Watchlist sheet</div>}

        <Popover open={Boolean(activeStock)} onOpenChange={(open) => { if (!open) closePopup() }}>
          <PopoverTrigger render={<button type="button" tabIndex={-1} aria-hidden="true" className="pointer-events-none absolute size-px opacity-0" style={{ left: activeStock?.x ?? -1, top: activeStock?.y ?? -1 }} />} />
          {activeStock && <PopoverContent side="right" align="start" sideOffset={10} collisionAvoidance={{ side: "shift", align: "shift" }} collisionPadding={12} style={{ backgroundColor: dark ? "#131313" : "#ffffff" }} className="h-[min(80vh,720px)] max-h-[min(80vh,720px)] w-[min(940px,calc(100vw-2rem))] max-w-[calc(100vw-2rem)] overflow-x-hidden overflow-y-auto rounded-xl border-0 bg-popover p-0 shadow-none ring-0" onPointerEnter={() => { insidePopupRef.current = true; clearTimer(closeTimerRef.current ?? undefined) }} onPointerLeave={() => { insidePopupRef.current = false; scheduleClose() }}>
            <TradingViewCompanyCard ticker={activeStock.stock.ticker} exchange={activeStock.stock.exchange} theme={dark ? "dark" : "light"} />
          </PopoverContent>}
        </Popover>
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

function buildTree(category: WatchlistCategory, period: MarketPeriod, weighting: Weighting, dark: boolean, surfaceColor: string) {
  const subcategories = category.subcategories.map((subcategory) => {
    const stocks = subcategory.stocks.map((stock) => {
      const changePct = stock.changes[period] ?? null
      const weightedValue = weighting === "marketCap"
        ? stock.marketCap
        : weighting === "dollarVolume" && stock.price != null && stock.volume != null
          ? stock.price * stock.volume
          : null
      return {
        ...stock,
        name: stock.companyName,
        // Keep rows with missing weighting data visible; their area falls back to one equal unit.
        value: weighting === "equal" ? 1 : Math.max(weightedValue ?? 1, 1),
        weightShare: 0,
        changePct,
        itemStyle: { color: tileColor(changePct, dark, surfaceColor), borderColor: surfaceColor },
      }
    })
    return { name: subcategory.name, value: stocks.reduce((total, stock) => total + stock.value, 0), children: stocks }
  })
  const totalWeight = subcategories.reduce((total, item) => total + item.value, 0)
  return subcategories.map((subcategory) => ({
    ...subcategory,
    children: subcategory.children.map((stock) => ({ ...stock, weightShare: totalWeight ? stock.value / totalWeight : 0 })),
  }))
}

function buildOption(data: ReturnType<typeof buildTree>, dark: boolean, surfaceColor: string): EChartsOption {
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
      upperLabel: { show: true, height: 18, color: muted, fontSize: 10, fontWeight: 600, padding: [1, 2] },
      itemStyle: { borderColor: border, borderWidth: 1, gapWidth: 3, borderRadius: 10 },
      levels: [
        { itemStyle: { borderWidth: 0, gapWidth: 4, borderColor: border } },
        {
          itemStyle: { borderWidth: 0, gapWidth: 4, borderColor: border, borderRadius: 10 },
          label: { show: false },
          upperLabel: { show: true, height: 18, color: muted, fontSize: 10, fontWeight: 600, padding: [1, 2] },
        },
        {
          itemStyle: { borderWidth: 0, gapWidth: 3, borderColor: border, borderRadius: 10 },
          label: {
            show: true,
            position: "insideTopLeft",
            padding: [8, 9],
            overflow: "truncate",
            formatter: (params: { data?: TreeLeaf }) => {
              const leaf = params.data
              if (!leaf) return ""
              const change = leaf.changePct == null ? "—" : `${leaf.changePct > 0 ? "+" : ""}${leaf.changePct.toFixed(2)}%`
              const direction = leaf.changePct == null || leaf.changePct === 0 ? "Neutral" : leaf.changePct > 0 ? "Up" : "Down"
              const indicator = direction === "Up" ? "↑" : direction === "Down" ? "↓" : "•"
              if (leaf.weightShare < 0.006) return `{tickerCompact|${leaf.ticker}}\n{changeCompact${direction}|${change}}`
              if (leaf.weightShare < 0.018) return `{tickerMedium|${leaf.ticker}}\n{changeMedium${direction}|${change}} {${direction.toLowerCase()}|${indicator}}`
              return `{ticker|${leaf.ticker}}\n{company|${leaf.companyName}}\n{change${direction}|${change}} {${direction.toLowerCase()}|${indicator}}`
            },
            rich: {
              up: { color: dark ? "#b7f7ce" : "#137333", backgroundColor: dark ? "rgba(183,247,206,0.16)" : "rgba(19,115,51,0.12)", borderRadius: 8, fontSize: 10, fontWeight: 700, padding: [1, 4] },
              down: { color: dark ? "#ffd1ce" : "#a50e0e", backgroundColor: dark ? "rgba(255,209,206,0.15)" : "rgba(165,14,14,0.1)", borderRadius: 8, fontSize: 10, fontWeight: 700, padding: [1, 4] },
              neutral: { color: muted, fontSize: 10, padding: [0, 2] },
              ticker: { color: foreground, fontSize: 18, fontWeight: 700, lineHeight: 22 },
              company: { color: dark ? "rgba(255,255,255,0.72)" : "rgba(32,33,36,0.72)", fontSize: 12, lineHeight: 17, width: 190, overflow: "truncate" },
              changeUp: { color: dark ? "#b7f7ce" : "#137333", fontSize: 15, fontWeight: 700, lineHeight: 20 },
              changeDown: { color: dark ? "#ffd1ce" : "#a50e0e", fontSize: 15, fontWeight: 700, lineHeight: 20 },
              changeNeutral: { color: dark ? "#e0e0e0" : "#5f6368", fontSize: 15, fontWeight: 700, lineHeight: 20 },
              tickerMedium: { color: foreground, fontSize: 13, fontWeight: 700, lineHeight: 16 },
              changeMediumUp: { color: dark ? "#b7f7ce" : "#137333", fontSize: 11, fontWeight: 700, lineHeight: 14 },
              changeMediumDown: { color: dark ? "#ffd1ce" : "#a50e0e", fontSize: 11, fontWeight: 700, lineHeight: 14 },
              changeMediumNeutral: { color: dark ? "#e0e0e0" : "#5f6368", fontSize: 11, fontWeight: 700, lineHeight: 14 },
              tickerCompact: { color: foreground, fontSize: 10, fontWeight: 700, lineHeight: 12 },
              changeCompactUp: { color: dark ? "#b7f7ce" : "#137333", fontSize: 9, fontWeight: 700, lineHeight: 11 },
              changeCompactDown: { color: dark ? "#ffd1ce" : "#a50e0e", fontSize: 9, fontWeight: 700, lineHeight: 11 },
              changeCompactNeutral: { color: dark ? "#e0e0e0" : "#5f6368", fontSize: 9, fontWeight: 700, lineHeight: 11 },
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
