"use client"

import {
  ArrowDownIcon,
  ArrowUpIcon,
  ArrowUpDownIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  RefreshCwIcon,
} from "lucide-react"
import { useCallback, useEffect, useMemo, useState } from "react"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Skeleton } from "@/components/ui/skeleton"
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

const dayNames = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"]

export function EarningsPage() {
  const [mode, setMode] = useState<EarningsMode>("earnings")
  const [week, setWeek] = useState(4)
  const [selected, setSelected] = useState(fallbackEarnings.today)
  const [query, setQuery] = useState("")
  const [filter, setFilter] = useState("all")
  const [data, setData] = useState(fallbackEarnings)
  const [loading, setLoading] = useState(false)
  const [refreshMessage, setRefreshMessage] = useState("")
  const [monthOffset, setMonthOffset] = useState(0)
  const [sortKey, setSortKey] = useState<SortKey>("marketCap")
  const [sortDirection, setSortDirection] = useState<"asc" | "desc">("desc")
  const [economicCalendarLoaded, setEconomicCalendarLoaded] = useState(false)

  const days = mode === "earnings"
    ? combineEarningsDays(data.days, data.upcoming ?? [])
    : data.days
  const [minAvailableMonth, maxAvailableMonth] = availableMonthRange(days, data.today)
  const selectedDay = days.find(
    (day) => day.date === sourceDate(selected, mode, week)
  )
  const rows = useMemo(
    () =>
      sortRows(
        filterRows(selectedDay?.rows ?? [], query, filter),
        sortKey,
        sortDirection
      ),
    [filter, query, selectedDay, sortDirection, sortKey]
  )
  const month = new Date(`${data.today}T12:00:00Z`)
  month.setUTCMonth(month.getUTCMonth() + monthOffset)
  const monthLabel = month.toLocaleDateString("en-US", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  })
  const calendarDays = getCalendarDays(month, days, mode, week)

  const loadEarnings = useCallback(async () => {
    const response = await fetch("/api/earnings", { cache: "no-store" })
    if (!response.ok) throw new Error("Could not load the latest earnings data.")
    const payload = await response.json()
    const next = normalizeEarningsResponse(payload)
    setData(next)
    setSelected(next.today)
    return payload.priceUpdate as { status?: string; runId?: number } | undefined
  }, [])

  const checkForPriceUpdates = useCallback(async (showSpinner: boolean) => {
    if (showSpinner) setLoading(true)
    setRefreshMessage("")
    try {
      const result = await loadEarnings()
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
    setQuery("")
    setFilter("all")
    if (nextMode === "earnings") {
      const combinedDays = combineEarningsDays(data.days, data.upcoming ?? [])
      const [minMonth, maxMonth] = availableMonthRange(combinedDays, data.today)
      const initialMonth = Math.min(maxMonth, Math.max(minMonth, 0))
      const targetMonth = new Date(`${data.today}T12:00:00Z`)
      targetMonth.setUTCMonth(targetMonth.getUTCMonth() + initialMonth)
      const monthStart = new Date(Date.UTC(targetMonth.getUTCFullYear(), targetMonth.getUTCMonth(), 1)).toISOString().slice(0, 10)
      const monthEnd = new Date(Date.UTC(targetMonth.getUTCFullYear(), targetMonth.getUTCMonth() + 1, 0)).toISOString().slice(0, 10)
      setMonthOffset(initialMonth)
      setSelected(combinedDays.find((day) => day.date >= monthStart && day.date <= monthEnd)?.date ?? monthStart)
    } else {
      setMonthOffset(0)
      setSelected(data.today)
    }
  }

  function changeMonth(direction: -1 | 1) {
    const nextOffset = mode === "earnings"
      ? Math.min(maxAvailableMonth, Math.max(minAvailableMonth, monthOffset + direction))
      : monthOffset + direction
    if (nextOffset === monthOffset) return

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
      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_360px]">
        <Card>
          <CardHeader className="border-b">
            <div className="flex items-start justify-between gap-4">
              <div>
                <CardTitle>
                  {mode === "reverse"
                    ? "Reverse earnings calendar"
                    : "Earnings calendar"}
                </CardTitle>
              </div>
              <Button
                variant="outline"
                size="sm"
                onClick={() => void refresh()}
                disabled={loading}
              >
                <RefreshCwIcon className={loading ? "animate-spin" : ""} />{" "}
                {loading ? "Updating…" : "Refresh"}
              </Button>
            </div>
            {refreshMessage && (
              <p className="text-sm text-muted-foreground" role="status" aria-live="polite">
                {refreshMessage}
              </p>
            )}
            <Tabs value={mode} onValueChange={changeMode} className="pt-3">
              <TabsList>
                <TabsTrigger value="reverse">Reverse earnings</TabsTrigger>
                <TabsTrigger value="earnings">Earning</TabsTrigger>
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
                disabled={mode === "earnings" && monthOffset <= minAvailableMonth}
                onClick={() => changeMonth(-1)}
              >
                <ChevronLeftIcon />
              </Button>
              <h2 className="font-heading font-semibold">{monthLabel}</h2>
              <Button
                variant="outline"
                size="icon-sm"
                aria-label="Next month"
                disabled={mode === "earnings" && monthOffset >= maxAvailableMonth}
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
                    title={day.date === data.today ? "Today" : undefined}
                    className={`min-h-16 rounded-lg border p-2 text-start transition-colors hover:bg-muted ${day.date === selected ? "border-primary bg-primary/15 ring-2 ring-primary/40" : day.date === data.today ? "border-amber-400/80 ring-1 ring-amber-400/40" : "border-border/60"}`}
                    onClick={() => setSelected(day.date)}
                  >
                    <span className="flex items-center justify-between gap-1 font-medium">
                      <span>{day.day}</span>
                      {day.date === data.today && (
                        <span className="text-[10px] font-semibold text-primary">
                          Today
                        </span>
                      )}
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
        <Card className="min-w-0 gap-0 overflow-hidden py-0">
          <CardContent className="p-0">
            <div className="relative h-150 w-full overflow-hidden">
              <iframe
                title="Myfxbook Economic Calendar"
                src="https://widget.mfbcdn.net/widget/calendar.html?lang=en&impacts=2,3&countries=Australia,Belgium,Canada,China,France,Germany,Italy,Japan,Mexico,New%20Zealand,South%20Africa,Spain,Switzerland,United%20Kingdom,United%20States"
                className={`h-[calc(100%-30px)] w-full border-0 mix-blend-multiply transition-opacity duration-300 dark:invert dark:mix-blend-screen ${economicCalendarLoaded ? "opacity-100" : "opacity-0"}`}
                loading="lazy"
                onLoad={() => {
                  window.setTimeout(() => setEconomicCalendarLoaded(true), 350)
                }}
              />
              {!economicCalendarLoaded && (
                <div
                  className="absolute inset-0 z-10 space-y-4 bg-card p-4"
                  role="status"
                  aria-label="Loading economic calendar"
                >
                  <div className="flex items-center justify-between border-b border-border/60 pb-3">
                    <Skeleton className="h-5 w-44" />
                    <Skeleton className="h-8 w-28 rounded-md" />
                  </div>
                  <div className="flex gap-3">
                    <Skeleton className="h-8 w-20 rounded-md" />
                    <Skeleton className="h-8 w-24 rounded-md" />
                    <Skeleton className="h-8 w-16 rounded-md" />
                  </div>
                  {Array.from({ length: 7 }, (_, index) => (
                    <div
                      key={index}
                      className="flex h-12 items-center gap-3 border-b border-border/40"
                    >
                      <Skeleton className="h-4 w-12 shrink-0" />
                      <Skeleton className="size-4 shrink-0 rounded-full" />
                      <Skeleton className="h-4 flex-1" />
                      <Skeleton className="h-4 w-16 shrink-0" />
                    </div>
                  ))}
                </div>
              )}
            </div>
          </CardContent>
        </Card>
      </div>
      <Card>
        <CardHeader>
          <div
            aria-label="Selected earnings summary"
            className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm"
          >
            <span className="font-semibold">
              {formatDate(selectedDay?.date ?? selected)}
            </span>
            <span className="text-muted-foreground">
              {mode === "reverse"
                ? `Reported results ${week} weeks earlier`
                : "Reported and upcoming earnings"}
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
          <div className="flex flex-row flex-nowrap items-center gap-2 overflow-x-auto pt-2">
            <Input
              className="w-64 shrink-0"
              placeholder="Search ticker or company"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
            <Select value={filter} onValueChange={(value) => { if (value) setFilter(value) }}>
              <SelectTrigger className="h-9 w-47 shrink-0" aria-label="Filter earnings results">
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
                <TableHead>Company</TableHead>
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
                  label="Revenue actual / est."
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
                  label="Revenue surprise"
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
                  label="Change since earnings (%)"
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
                    colSpan={10}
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
      <TableCell className="max-w-56 whitespace-normal">{row.name}</TableCell>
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

function filterRows(rows: EarningsRow[], query: string, filter: string) {
  const normalized = query.toLowerCase().trim()
  return rows.filter(
    (row) => {
      const result = row.result.toLowerCase().trim()
      return (!normalized ||
        row.ticker.toLowerCase().includes(normalized) ||
        row.name.toLowerCase().includes(normalized)) &&
      (filter === "all" ||
        (filter === "beat" && result === "double beat") ||
        (filter === "miss" && result === "double miss") ||
        (filter === "available" &&
          (row.epsSurprise != null || row.revenueSurprise != null)))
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

function monthOffsetFromToday(value: string, today: string) {
  const date = new Date(`${value}T12:00:00Z`)
  const current = new Date(`${today}T12:00:00Z`)
  return (date.getUTCFullYear() - current.getUTCFullYear()) * 12
    + date.getUTCMonth() - current.getUTCMonth()
}

function availableMonthRange(days: EarningsDay[], today: string): [number, number] {
  if (!days.length) return [0, 0]
  const offsets = days.map((day) => monthOffsetFromToday(day.date, today))
  return [Math.min(...offsets), Math.max(...offsets)]
}

function formatDate(value: string) {
  return new Date(`${value}T12:00:00Z`).toLocaleDateString("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  })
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
