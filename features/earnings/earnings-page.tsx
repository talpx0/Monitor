"use client"

import {
  ArrowDownIcon,
  ArrowUpIcon,
  ArrowUpDownIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  RefreshCwIcon,
} from "lucide-react"
import { createElement, useCallback, useEffect, useMemo, useRef, useState } from "react"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardHeader,
} from "@/components/ui/card"
import { getDateTimeFormatter } from "@/lib/intl-formatters"
import { fetchJsonWithUserCache } from "@/lib/user-data-cache"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { HeaderPortal } from "@/kit/shell/header-portal"

import {
  combineEarningsDays,
  fallbackEarnings,
  normalizeEarningsResponse,
  type EarningsDay,
  type EarningsMode,
  type EarningsRow,
} from "./data"
import { TradingViewCompanyHoverCard } from "@/components/tradingview/tradingview-company-hover-card"

type SortKey =
  | "marketCap"
  | "eps"
  | "revenue"
  | "epsSurprise"
  | "revenueSurprise"
  | "result"
  | "priceChangeSinceEarnings"

const economicCalendarScriptUrl = "https://vunelix.com/assets/bundles/js/widgets/calendars/vunelix-economic-calendar.js"
let economicCalendarScriptPromise: Promise<void> | undefined
const economicCalendarCustomCss = `
  .screener-main-content.dividends-calendar-wrapper,
  .dividends-calendar-wrapper .container-xxl,
  .dividends-calendar-wrapper .data-controls,
  .dividends-calendar-wrapper .fx-table-scroll-shadow,
  .dividends-calendar-wrapper .screener-table-container,
  .dividends-calendar-wrapper .table-responsive,
  .dividends-calendar-wrapper table,
  .dividends-calendar-wrapper thead,
  .dividends-calendar-wrapper tbody,
  .dividends-calendar-wrapper tr,
  .dividends-calendar-wrapper th,
  .dividends-calendar-wrapper td {
    background: var(--economic-calendar-card) !important;
    background-color: var(--economic-calendar-card) !important;
    color: var(--economic-calendar-foreground);
  }

  .dividends-calendar-wrapper {
    height: 100% !important;
    max-height: 100% !important;
    overflow-y: auto !important;
    color: var(--economic-calendar-foreground) !important;
    scrollbar-width: thin;
    scrollbar-color: color-mix(in oklab, var(--muted-foreground, #888) 45%, transparent) transparent;
  }

  .dividends-calendar-wrapper > .container-xxl {
    padding-right: 0 !important;
  }

  .dividends-calendar-wrapper::-webkit-scrollbar {
    width: 3px;
  }

  .dividends-calendar-wrapper::-webkit-scrollbar-track {
    background: transparent;
  }

  .dividends-calendar-wrapper::-webkit-scrollbar-thumb {
    border-radius: 9999px;
    background-color: color-mix(in oklab, var(--muted-foreground, #888) 45%, transparent);
  }

  .dividends-calendar-wrapper::-webkit-scrollbar-thumb:hover {
    background-color: color-mix(in oklab, var(--muted-foreground, #888) 70%, transparent);
  }
`

const dayNames = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"]

export function EarningsPage() {
  const economicCalendarRef = useRef<HTMLDivElement>(null)
  const [mode, setMode] = useState<EarningsMode>("earnings")
  const [week, setWeek] = useState(4)
  const [selected, setSelected] = useState(fallbackEarnings.today)
  const [filter, setFilter] = useState("all")
  const [data, setData] = useState(fallbackEarnings)
  const [loading, setLoading] = useState(false)
  const [refreshMessage, setRefreshMessage] = useState("")
  const [monthOffset, setMonthOffset] = useState(0)
  const [sortKey, setSortKey] = useState<SortKey>("marketCap")
  const [sortDirection, setSortDirection] = useState<"asc" | "desc">("desc")

  useEffect(() => {
    const root = economicCalendarRef.current
    if (!root) return

    const widget = root.querySelector<HTMLElement>("vunelix-economic-calendar")
    widget?.style.setProperty("--economic-calendar-card", "var(--card)")
    widget?.style.setProperty("--economic-calendar-muted", "var(--muted)")
    widget?.style.setProperty("--economic-calendar-foreground", "var(--foreground)")
    widget?.style.setProperty("--economic-calendar-border", "var(--border)")

    let attribution: HTMLElement | null = null
    let observer: MutationObserver | undefined
    let disposed = false
    const moveAttributionToHeader = () => {
      const headerSlot = document.getElementById("app-header-slot")
      if (!headerSlot) return

      const credit =
        headerSlot.querySelector<HTMLElement>("[data-earnings-attribution='true']") ??
        root.querySelector<HTMLElement>(".vnx-credit") ??
        widget?.shadowRoot?.querySelector<HTMLElement>(".vnx-credit")
      if (!credit) return

      credit.style.setProperty("position", "static", "important")
      credit.style.setProperty("margin", "0", "important")
      credit.style.setProperty("padding", "0", "important")
      credit.style.setProperty("font-size", "10px", "important")
      credit.style.setProperty("line-height", "1.25", "important")
      credit.querySelector("a")?.style.setProperty("font-size", "10px", "important")
      credit.dataset.earningsAttribution = "true"
      const portalControls = headerSlot.firstElementChild
      if (credit.parentElement !== headerSlot || credit.nextElementSibling !== portalControls) {
        headerSlot.insertBefore(credit, portalControls)
      }
      attribution = credit
    }

    void loadEconomicCalendarScript()
      .then(() => {
        if (disposed || !widget?.shadowRoot) return
        observer = new MutationObserver(moveAttributionToHeader)
        observer.observe(widget.shadowRoot, { childList: true, subtree: true })
        moveAttributionToHeader()
      })
      .catch(() => undefined)

    return () => {
      disposed = true
      observer?.disconnect()
      attribution?.remove()
    }
  }, [])

  const days = mode === "earnings"
    ? combineEarningsDays(data.days, data.upcoming ?? [])
    : data.days
  const selectedDay = days.find(
    (day) => day.date === sourceDate(selected, mode, week)
  )
  const rows = useMemo(
    () =>
      sortRows(
        filterRows(selectedDay?.rows ?? [], filter),
        sortKey,
        sortDirection
      ),
    [filter, selectedDay, sortDirection, sortKey]
  )
  const month = new Date(`${data.today}T12:00:00Z`)
  month.setUTCMonth(month.getUTCMonth() + monthOffset)
  const monthLabel = getDateTimeFormatter("en-US", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(month)
  const calendarDays = getCalendarDays(month, days, mode, week)

  const loadEarnings = useCallback(async (forceRefresh = false) => {
    const payload = await fetchJsonWithUserCache<{
      priceUpdate?: { status?: string; runId?: number }
    } & Record<string, unknown>>("/api/earnings", {
      ttlMs: 60_000,
      forceRefresh,
    })
    const next = normalizeEarningsResponse(payload)
    setData(next)
    setSelected(next.today)
    return payload.priceUpdate as { status?: string; runId?: number } | undefined
  }, [])

  const checkForPriceUpdates = useCallback(async (showSpinner: boolean) => {
    if (showSpinner) setLoading(true)
    setRefreshMessage("")
    try {
      const result = await loadEarnings(showSpinner)
      if (["dispatched", "running", "rate_limited"].includes(result?.status ?? "")) {
        setRefreshMessage("Showing current data while the price update runs…")
        for (let attempt = 0; attempt < 120; attempt += 1) {
          await new Promise((resolve) => window.setTimeout(resolve, 5000))
          const statusUrl = result?.runId
            ? `/api/earnings/refresh?runId=${encodeURIComponent(String(result.runId))}`
            : "/api/earnings/refresh"
          const statusResponse = await fetch(statusUrl, { cache: "no-store" })
          const status = await statusResponse.json()
          if (!statusResponse.ok || status.status === "unavailable") {
            setRefreshMessage("Price update status is unavailable. Existing data remains visible.")
            return
          }
          if (status.status === "queued" || status.status === "in_progress") {
            setRefreshMessage("Showing current data while the price update runs…")
            continue
          }
          if (status.status === "completed") {
            if (status.conclusion !== "success") {
              setRefreshMessage("The price update failed. Existing data remains visible.")
              return
            }
            await new Promise((resolve) => window.setTimeout(resolve, 1500))
            const latest = await loadEarnings()
            setRefreshMessage(latest?.status === "fresh"
              ? "Latest prices loaded."
              : "Price workflow completed; no fresh bar was available. Existing values remain visible.")
            return
          }
        }
        setRefreshMessage("Price update is still running. Existing data remains visible.")
        return
      }
      if (result?.status === "fresh") setRefreshMessage("Prices are current; no update was needed.")
      else if (result?.status === "outside_window") setRefreshMessage("")
      else if (result?.status === "token_missing") setRefreshMessage("Latest data loaded, but the server GitHub token is not configured.")
      else if (result?.status === "unavailable") setRefreshMessage("")
      else setRefreshMessage("Latest GitHub data loaded.")
    } catch (error) {
      setRefreshMessage(error instanceof Error ? error.message : "Earnings refresh failed.")
    } finally {
      if (showSpinner) setLoading(false)
    }
  }, [loadEarnings])

  const refresh = useCallback(() => checkForPriceUpdates(true), [checkForPriceUpdates])

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void checkForPriceUpdates(false).catch(() => setRefreshMessage("Could not load the latest earnings data."))
    }, 0)
    return () => window.clearTimeout(timer)
  }, [checkForPriceUpdates])

  function changeMode(value: string) {
    const nextMode = value as EarningsMode
    setMode(nextMode)
    setFilter("all")
    if (nextMode === "earnings") {
      setMonthOffset(0)
      setSelected(data.today)
    } else {
      setMonthOffset(0)
      setSelected(data.today)
    }
  }

  function changeMonth(direction: -1 | 1) {
    const nextOffset = monthOffset + direction

    setMonthOffset(nextOffset)
    if (mode === "earnings") {
      const targetMonth = new Date(`${data.today}T12:00:00Z`)
      targetMonth.setUTCMonth(targetMonth.getUTCMonth() + nextOffset)
      const monthStart = new Date(
        Date.UTC(targetMonth.getUTCFullYear(), targetMonth.getUTCMonth(), 1)
      )
        .toISOString()
        .slice(0, 10)
      const monthEnd = new Date(
        Date.UTC(targetMonth.getUTCFullYear(), targetMonth.getUTCMonth() + 1, 0)
      )
        .toISOString()
        .slice(0, 10)
      const firstEarningsDate = days.find(
        (day) => day.date >= monthStart && day.date <= monthEnd
      )?.date
      setSelected(firstEarningsDate ?? monthStart)
    }
  }

  function changeSort(nextKey: SortKey) {
    if (sortKey === nextKey) {
      setSortDirection((current) => (current === "asc" ? "desc" : "asc"))
      return
    }
    setSortKey(nextKey)
    setSortDirection(nextKey === "result" ? "asc" : "desc")
  }

  return (
    <div className="flex min-w-0 flex-1 flex-col gap-6">
      <HeaderPortal>
        <div className="flex shrink-0 items-center gap-2 text-xs text-muted-foreground">
          <Button
            variant="outline"
            size="icon-sm"
            onClick={() => void refresh()}
            disabled={loading}
            aria-label={loading ? "Updating earnings" : "Refresh earnings"}
            title={loading ? "Updating earnings" : "Refresh earnings"}
          >
            <RefreshCwIcon className={loading ? "animate-spin" : ""} />
          </Button>
        </div>
      </HeaderPortal>
      <div className="grid gap-4 xl:grid-cols-[minmax(0,1.4fr)_minmax(420px,1fr)]">
        <Card>
          <CardHeader className="border-b">
            {refreshMessage && (
              <p className="text-sm text-muted-foreground" role="status" aria-live="polite">
                {refreshMessage}
              </p>
            )}
            <Tabs value={mode} onValueChange={changeMode} className="pt-3">
              <TabsList>
                <TabsTrigger value="reverse">Reverse earnings</TabsTrigger>
                <TabsTrigger value="earnings">Now &amp; Upcoming</TabsTrigger>
              </TabsList>
            </Tabs>
          </CardHeader>
          <CardContent className="space-y-4 pt-4">
            {mode === "reverse" && (
              <div
                className="flex gap-1 rounded-lg bg-muted p-1"
                aria-label="Reverse earnings period"
              >
                {[2, 4, 6].map((value) => (
                  <Button
                    key={value}
                    variant={week === value ? "default" : "ghost"}
                    size="sm"
                    aria-pressed={week === value}
                    onClick={() => setWeek(value)}
                  >
                    {value}w ago
                  </Button>
                ))}
              </div>
            )}
            <div className="flex items-center justify-between">
              <Button
                variant="outline"
                size="icon-sm"
                aria-label="Previous month"
                onClick={() => changeMonth(-1)}
              >
                <ChevronLeftIcon />
              </Button>
              <h2 className="font-heading font-semibold">{monthLabel}</h2>
              <Button
                variant="outline"
                size="icon-sm"
                aria-label="Next month"
                onClick={() => changeMonth(1)}
              >
                <ChevronRightIcon />
              </Button>
            </div>
            <div className="grid grid-cols-7 gap-1 text-center text-xs text-muted-foreground">
              {dayNames.map((name) => (
                <div key={name} className="py-2">
                  {name}
                </div>
              ))}
              {calendarDays.map((day) =>
                day.day == null ? (
                  <div key={day.date} className="min-h-16" />
                ) : (
                  <button
                    key={day.date}
                    type="button"
                    aria-pressed={day.date === selected}
                    className={`min-h-16 rounded-lg border p-2 text-start transition-colors hover:bg-muted ${day.date === selected ? "border-primary bg-primary/15 ring-2 ring-primary/40" : day.date === data.today ? "border-amber-400/80 ring-1 ring-amber-400/40" : "border-border/60"}`}
                    onClick={() => setSelected(day.date)}
                  >
                    <span className="flex items-center justify-between gap-1 font-medium">
                      <span>{day.day}</span>
                    </span>
                    <span
                      className={`mt-2 block text-xs ${day.rows.length ? "font-semibold text-primary" : "text-muted-foreground"}`}
                    >
                      {day.rows.length || "—"}
                    </span>
                  </button>
                )
              )}
            </div>
          </CardContent>
        </Card>
        <Card className="min-w-0 gap-0 overflow-hidden bg-card py-0">
          <CardContent className="p-0">
            <div className="relative h-150 w-full overflow-hidden">
              <div ref={economicCalendarRef} className="h-full w-full">
                {createElement("vunelix-economic-calendar", {
                  "data-countries": "US",
                  "data-bg-color": "var(--card),var(--card)",
                  "data-custom-css": economicCalendarCustomCss,
                  className: "panel-scroll-area block h-full w-full overflow-x-hidden overflow-y-auto",
                  style: { backgroundColor: "var(--card)" },
                })}
              </div>
            </div>
          </CardContent>
        </Card>
      </div>
      <Card>
        <CardHeader>
          <div className="flex min-w-0 flex-nowrap items-center gap-2 overflow-x-auto">
            <div
              aria-label="Selected earnings summary"
              className="flex shrink-0 flex-nowrap items-center gap-x-3 text-sm"
            >
              <span className="font-semibold">
                {formatDate(selectedDay?.date ?? selected)}
              </span>
              <span className="text-muted-foreground">
                {selectedDay?.rows.length ?? 0} companies
              </span>
              <Badge variant="secondary">
                {selectedDay?.rows.filter((row) =>
                  row.result.toLowerCase().includes("beat")
                ).length ?? 0}{" "}
                beats
              </Badge>
              <Badge variant="outline">
                {selectedDay?.rows.filter((row) =>
                  row.result.toLowerCase().includes("miss")
                ).length ?? 0}{" "}
                misses
              </Badge>
            </div>
            <Select value={filter} onValueChange={(value) => { if (value) setFilter(value) }}>
              <SelectTrigger className="ms-auto h-9 w-47 shrink-0" aria-label="Filter earnings results">
                <SelectValue>
                  {filter === "beat"
                    ? "Double beat"
                    : filter === "miss"
                      ? "Double miss"
                      : filter === "available"
                        ? "Comparable estimates"
                        : "All results"}
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All results</SelectItem>
                <SelectItem value="beat">Double beat</SelectItem>
                <SelectItem value="miss">Double miss</SelectItem>
                <SelectItem value="available">Comparable estimates</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-10">#</TableHead>
                <TableHead>Ticker</TableHead>
                <SortableHead
                  label="Market cap"
                  sortKey="marketCap"
                  activeKey={sortKey}
                  direction={sortDirection}
                  onSort={changeSort}
                />
                <SortableHead
                  label="EPS actual / est."
                  sortKey="eps"
                  activeKey={sortKey}
                  direction={sortDirection}
                  onSort={changeSort}
                />
                <SortableHead
                  label="Rev actual / est."
                  sortKey="revenue"
                  activeKey={sortKey}
                  direction={sortDirection}
                  onSort={changeSort}
                />
                <SortableHead
                  label="EPS surprise"
                  sortKey="epsSurprise"
                  activeKey={sortKey}
                  direction={sortDirection}
                  onSort={changeSort}
                />
                <SortableHead
                  label="Rev surprise"
                  sortKey="revenueSurprise"
                  activeKey={sortKey}
                  direction={sortDirection}
                  onSort={changeSort}
                />
                <SortableHead
                  label="Result"
                  sortKey="result"
                  activeKey={sortKey}
                  direction={sortDirection}
                  onSort={changeSort}
                />
                <SortableHead
                  label="Since earnings (%)"
                  sortKey="priceChangeSinceEarnings"
                  activeKey={sortKey}
                  direction={sortDirection}
                  onSort={changeSort}
                />
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.length ? (
                rows.map((row, index) => (
                  <EarningsTableRow
                    key={row.ticker}
                    row={row}
                    rank={index + 1}
                  />
                ))
              ) : (
                <TableRow>
                  <TableCell
                    colSpan={9}
                    className="h-24 text-center text-muted-foreground"
                  >
                    No companies match this selection.
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
          <p className="pt-3 text-xs text-muted-foreground">
            Showing {rows.length} of {selectedDay?.rows.length ?? 0}.
          </p>
        </CardContent>
      </Card>
    </div>
  )
}

function loadEconomicCalendarScript() {
  if (!economicCalendarScriptPromise) {
    economicCalendarScriptPromise = new Promise<void>((resolve, reject) => {
      if (customElements.get("vunelix-economic-calendar")) {
        resolve()
        return
      }

      const existing = document.querySelector<HTMLScriptElement>(
        `script[src="${economicCalendarScriptUrl}"]`
      )
      const script = existing ?? document.createElement("script")
      script.type = "module"
      script.src = economicCalendarScriptUrl
      script.addEventListener("load", () => resolve(), { once: true })
      script.addEventListener("error", () => reject(new Error("Vunelix economic calendar failed to load.")), { once: true })
      if (!existing) document.head.append(script)
    })
  }

  return economicCalendarScriptPromise
}

function EarningsTableRow({ row, rank }: { row: EarningsRow; rank: number }) {
  return (
    <TableRow>
      <TableCell className="text-muted-foreground tabular-nums">
        {rank}
      </TableCell>
      <TableCell>
        <TradingViewCompanyHoverCard
          ticker={row.ticker}
          exchange={row.exchange}
        >
          {row.ticker}
        </TradingViewCompanyHoverCard>
      </TableCell>
      <TableCell>{formatCap(row.marketCap)}</TableCell>
      <TableCell>
        <MetricPair actual={row.eps} estimate={row.epsEstimate} />
      </TableCell>
      <TableCell>
        <MetricPair
          actual={formatRevenue(row.revenue)}
          estimate={formatRevenue(row.revenueEstimate)}
        />
      </TableCell>
      <TableCell>
        <span className={surpriseClass(row.epsSurprise)}>
          {formatPercent(row.epsSurprise)}
        </span>
      </TableCell>
      <TableCell>
        <span className={surpriseClass(row.revenueSurprise)}>
          {formatPercent(row.revenueSurprise)}
        </span>
      </TableCell>
      <TableCell>
        <ResultBadge result={row.result} />
      </TableCell>
      <TableCell>
        <span className={surpriseClass(row.priceChangeSinceEarnings ?? null)}>
          {formatFractionPercent(row.priceChangeSinceEarnings ?? null)}
        </span>
      </TableCell>
    </TableRow>
  )
}

function SortableHead({
  label,
  sortKey,
  activeKey,
  direction,
  onSort,
}: {
  label: string
  sortKey: SortKey
  activeKey: SortKey
  direction: "asc" | "desc"
  onSort: (key: SortKey) => void
}) {
  const active = sortKey === activeKey
  return (
    <TableHead
      aria-sort={
        active ? (direction === "asc" ? "ascending" : "descending") : "none"
      }
    >
      <button
        type="button"
        className="inline-flex items-center gap-1 rounded px-1 py-1 text-start hover:bg-muted"
        onClick={() => onSort(sortKey)}
      >
        {label}
        {active ? (
          direction === "asc" ? (
            <ArrowUpIcon className="size-3" />
          ) : (
            <ArrowDownIcon className="size-3" />
          )
        ) : (
          <ArrowUpDownIcon className="size-3 text-muted-foreground" />
        )}
      </button>
    </TableHead>
  )
}

function MetricPair({
  actual,
  estimate,
}: {
  actual: number | string | null
  estimate: number | string | null
}) {
  return (
    <span className="tabular-nums">
      <span className="font-medium">
        {typeof actual === "number" ? formatNumber(actual) : (actual ?? "N/A")}
      </span>
      <span className="text-muted-foreground">
        {" "}
        /{" "}
        {typeof estimate === "number"
          ? formatNumber(estimate)
          : (estimate ?? "N/A")}
      </span>
    </span>
  )
}

function ResultBadge({ result }: { result: string }) {
  const normalized = result.toLowerCase()
  const className =
    normalized === "double beat"
      ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
      : normalized === "double miss"
        ? "border-rose-500/30 bg-rose-500/10 text-rose-600 dark:text-rose-400"
        : normalized.includes("unknown") || normalized === "unavailable"
          ? "border-border bg-muted text-muted-foreground"
          : "border-slate-400/30 bg-slate-500/10 text-slate-600 dark:text-slate-300"
  return (
    <Badge variant="outline" className={className}>
      {result}
    </Badge>
  )
}

function surpriseClass(value: number | null) {
  if (value == null || value === 0) return "text-muted-foreground"
  return value > 0
    ? "text-emerald-600 dark:text-emerald-400"
    : "text-rose-600 dark:text-rose-400"
}

function filterRows(rows: EarningsRow[], filter: string) {
  return rows.filter(
    (row) => {
      const result = row.result.toLowerCase().trim()
      return filter === "all" ||
        (filter === "beat" && result === "double beat") ||
        (filter === "miss" && result === "double miss") ||
        (filter === "available" &&
          (row.epsSurprise != null || row.revenueSurprise != null))
    }
  )
}

function sortRows(
  rows: EarningsRow[],
  key: SortKey,
  direction: "asc" | "desc"
) {
  const multiplier = direction === "asc" ? 1 : -1
  return [...rows].sort((left, right) => {
    if (key === "result")
      return (
        multiplier *
        resultRank(left.result).localeCompare(resultRank(right.result))
      )
    const leftValue = left[key]
    const rightValue = right[key]
    if (typeof leftValue !== "number" || typeof rightValue !== "number") {
      if (leftValue == null && rightValue == null) return 0
      if (leftValue == null) return 1
      if (rightValue == null) return -1
      return multiplier * String(leftValue).localeCompare(String(rightValue))
    }
    return multiplier * (leftValue - rightValue)
  })
}

function resultRank(value: string) {
  const normalized = value.toLowerCase()
  if (normalized === "double beat") return "0-double beat"
  if (normalized.includes("beat") && !normalized.includes("miss"))
    return "1-beat"
  if (normalized.includes("miss") && !normalized.includes("beat"))
    return "2-miss"
  if (normalized === "double miss") return "3-double miss"
  return "4-unavailable"
}

function getCalendarDays(
  month: Date,
  days: EarningsDay[],
  mode: EarningsMode,
  week: number
) {
  const first = new Date(
    Date.UTC(month.getUTCFullYear(), month.getUTCMonth(), 1)
  )
  const count = new Date(
    Date.UTC(month.getUTCFullYear(), month.getUTCMonth() + 1, 0)
  ).getUTCDate()
  const map = new Map(days.map((day) => [day.date, day]))
  return [
    ...Array.from({ length: first.getUTCDay() }, (_, index) => ({
      date: `empty-${index}`,
      day: null,
      rows: [] as EarningsRow[],
    })),
    ...Array.from({ length: count }, (_, index) => {
      const date = new Date(
        Date.UTC(month.getUTCFullYear(), month.getUTCMonth(), index + 1)
      )
        .toISOString()
        .slice(0, 10)
      return {
        date,
        day: index + 1,
        rows: map.get(sourceDate(date, mode, week))?.rows ?? [],
      }
    }),
  ]
}

function sourceDate(value: string, mode: EarningsMode, week: number) {
  if (mode === "earnings") return value
  const date = new Date(`${value}T12:00:00Z`)
  date.setUTCDate(date.getUTCDate() - week * 7)
  return date.toISOString().slice(0, 10)
}

function formatDate(value: string) {
  return getDateTimeFormatter("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(`${value}T12:00:00Z`))
}
function formatCap(value: number | null) {
  return value == null
    ? "N/A"
    : value >= 1e12
      ? `$${(value / 1e12).toFixed(2)}T`
      : value >= 1e9
        ? `$${(value / 1e9).toFixed(2)}B`
        : `$${(value / 1e6).toFixed(0)}M`
}
function formatRevenue(value: number | null) {
  return value == null ? "N/A" : `$${(value / 1e6).toFixed(1)}M`
}
function formatNumber(value: number | null) {
  return value == null ? "N/A" : value.toFixed(2)
}
function formatPercent(value: number | null) {
  return value == null ? "N/A" : `${value > 0 ? "+" : ""}${value.toFixed(2)}%`
}
function formatFractionPercent(value: number | null) {
  if (value == null) return "N/A"
  const percent = value * 100
  return `${percent > 0 ? "+" : ""}${percent.toFixed(2)}%`
}
