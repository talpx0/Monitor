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

const dayNames = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"]
const reverseIpoPeriods = ["10D", "25D", "30D", "90D", "180D", "12M", "15M"]

type IpoRecord = {
  cik?: unknown
  exchange?: unknown
  filing_date?: unknown
  listing_date?: unknown
  name?: unknown
  priced_date?: unknown
  status?: unknown
  ticker?: unknown
}

type IpoCalendarFile = { rows?: IpoRecord[] }

export function EarningsPage() {
  const [reverseIpoPeriod, setReverseIpoPeriod] = useState("30D")
  const [ipoMonthOffset, setIpoMonthOffset] = useState(0)
  const [ipoSelectedDate, setIpoSelectedDate] = useState(fallbackEarnings.today)
  const [mode, setMode] = useState<EarningsMode>("earnings")
  const [week, setWeek] = useState(4)
  const [selected, setSelected] = useState(fallbackEarnings.today)
  const [showSelectedDayTemplate, setShowSelectedDayTemplate] = useState(true)
  const [filter, setFilter] = useState("all")
  const [data, setData] = useState(fallbackEarnings)
  const [loading, setLoading] = useState(false)
  const [refreshMessage, setRefreshMessage] = useState("")
  const [monthOffset, setMonthOffset] = useState(0)
  const [sortKey, setSortKey] = useState<SortKey>("marketCap")
  const [sortDirection, setSortDirection] = useState<"asc" | "desc">("desc")
  const [historicalIpos, setHistoricalIpos] = useState<IpoRecord[]>([])
  const [historicalIpoError, setHistoricalIpoError] = useState("")
  const [ipoLoading, setIpoLoading] = useState(true)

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
  const ipoMonth = new Date(`${data.today}T12:00:00Z`)
  ipoMonth.setUTCMonth(ipoMonth.getUTCMonth() + ipoMonthOffset)
  const ipoMonthLabel = getDateTimeFormatter("en-US", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(ipoMonth)
  const ipoCalendarDays = getIpoCalendarDays(ipoMonth, historicalIpos, reverseIpoPeriod)
  const selectedIpoSourceDate = ipoSourceDate(ipoSelectedDate, reverseIpoPeriod)
  const selectedIpoRows = historicalIpos.filter((row) => ipoString(row.listing_date) === selectedIpoSourceDate)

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

  useEffect(() => {
    let cancelled = false
    const loadIpoFiles = async () => {
      const results = await Promise.allSettled([
        fetchJsonWithUserCache<IpoCalendarFile>("/api/published-data?path=ipo-calendar-historical.json", { ttlMs: 60_000 }),
      ])
      if (cancelled) return

      const historical = results[0]
      if (historical.status === "fulfilled") {
        setHistoricalIpos(Array.isArray(historical.value.rows) ? historical.value.rows : [])
      } else {
        setHistoricalIpoError(historical.reason instanceof Error ? historical.reason.message : "Historical IPO data could not be loaded.")
      }

      setIpoLoading(false)
    }

    void loadIpoFiles()
    return () => { cancelled = true }
  }, [])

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
        <div className="flex min-w-0 shrink-0 items-center gap-2 text-xs text-muted-foreground">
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
      <div className="grid gap-4 xl:grid-cols-2">
      <div className="grid gap-4">
        <Card>
          <CardHeader className="border-b">
            {refreshMessage && (
              <p className="text-sm text-muted-foreground" role="status" aria-live="polite">
                {refreshMessage}
              </p>
            )}
            <Tabs value={mode} onValueChange={changeMode} className="pt-3">
              <TabsList aria-label="Earnings view">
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
                    onClick={() => {
                      setSelected(day.date)
                    }}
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
      </div>
      <Card className="h-full min-h-128 xl:col-start-2 xl:row-start-1">
        <CardHeader className="border-b">
          <Tabs className="pt-3" value="reverse-ipo">
            <TabsList aria-label="IPO view">
              <TabsTrigger value="reverse-ipo">Reverse IPO</TabsTrigger>
            </TabsList>
          </Tabs>
        </CardHeader>
        <CardContent className="flex-1 space-y-4 pt-4">
          {ipoLoading ? (
            <p className="text-sm text-muted-foreground" role="status">Loading IPO data…</p>
          ) : historicalIpoError ? (
            <p className="text-sm text-destructive" role="alert">{historicalIpoError}</p>
          ) : (
            <>
              <div className="flex flex-wrap gap-1 rounded-lg bg-muted p-1" aria-label="Reverse IPO period">
                {reverseIpoPeriods.map((period) => (
                  <Button
                    key={period}
                    variant={reverseIpoPeriod === period ? "default" : "ghost"}
                    size="sm"
                    aria-pressed={reverseIpoPeriod === period}
                    onClick={() => setReverseIpoPeriod(period)}
                  >
                    {period}
                  </Button>
                ))}
              </div>
              <div className="flex items-center justify-between">
                <Button variant="outline" size="icon-sm" aria-label="Previous IPO month" onClick={() => setIpoMonthOffset((offset) => offset - 1)}>
                  <ChevronLeftIcon />
                </Button>
                <h2 className="font-heading font-semibold">{ipoMonthLabel}</h2>
                <Button variant="outline" size="icon-sm" aria-label="Next IPO month" onClick={() => setIpoMonthOffset((offset) => offset + 1)}>
                  <ChevronRightIcon />
                </Button>
              </div>
              <div className="grid grid-cols-7 gap-1 text-center text-xs text-muted-foreground">
                {dayNames.map((name) => <div key={name} className="py-2">{name}</div>)}
                {ipoCalendarDays.map((day) => day.day == null ? (
                  <div key={day.date} className="min-h-16" />
                ) : (
                  <button
                    key={day.date}
                    type="button"
                    aria-pressed={day.date === ipoSelectedDate}
                    aria-label={`Select IPO calendar date ${day.date}; ${day.rows.length} IPOs listed on ${ipoSourceDate(day.date, reverseIpoPeriod)}`}
                    onClick={() => {
                      setIpoSelectedDate(day.date)
                      setShowSelectedDayTemplate(true)
                    }}
                    className={`min-h-16 rounded-lg border p-2 text-start transition-colors hover:bg-muted ${day.date === ipoSelectedDate ? "border-primary bg-primary/15 ring-2 ring-primary/40" : day.date === data.today ? "border-amber-400/80 ring-1 ring-amber-400/40" : "border-border/60"}`}
                  >
                    <span className="flex items-center justify-between gap-1 font-medium"><span>{day.day}</span></span>
                    <span className={`mt-2 block text-xs ${day.rows.length ? "font-semibold text-primary" : "text-muted-foreground"}`}>
                      {day.rows.length || "—"}
                    </span>
                  </button>
                ))}
              </div>
            </>
          )}
        </CardContent>
      </Card>
      <Card className="xl:col-span-2 xl:row-start-2">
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
      {showSelectedDayTemplate && (
        <Card className="min-h-32 xl:col-span-2">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm">
              {formatDate(selectedIpoSourceDate)}
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            {selectedIpoRows.length > 0 ? selectedIpoRows.map((row, index) => (
              <IpoSummaryRow key={`${ipoString(row.cik) || ipoString(row.ticker) || ipoString(row.name)}-${index}`} row={row} />
            )) : <p className="text-sm text-muted-foreground">No IPOs match this date.</p>}
          </CardContent>
        </Card>
      )}
      </div>
    </div>
  )
}

function IpoSummaryRow({ row }: { row: IpoRecord }) {
  const ticker = ipoString(row.ticker)
  const name = ipoString(row.name) || ticker || ipoString(row.cik) || "Unnamed IPO"
  const exchange = ipoString(row.exchange)
  const status = ipoString(row.status) || "unknown"
  const listingDate = ipoString(row.listing_date)
  const pricedDate = ipoString(row.priced_date)
  const filingDate = ipoString(row.filing_date)
  return (
    <div className="flex items-start justify-between gap-3 py-2">
      <div className="flex min-w-0 items-center gap-2">
        {ticker ? (
          <TradingViewCompanyHoverCard
            ticker={ticker}
            exchange={exchange || undefined}
            triggerClassName="shrink-0 truncate text-xs text-muted-foreground"
          >
            {[ticker, exchange].filter(Boolean).join(" · ")}
          </TradingViewCompanyHoverCard>
        ) : (
          <p className="shrink-0 truncate text-xs text-muted-foreground">
            {filingDate ? `Filed ${formatIpoDate(filingDate)}` : "Registration"}
          </p>
        )}
        <p className="min-w-0 truncate text-sm font-medium" title={name}>{name}</p>
        {!listingDate && !pricedDate && filingDate && (
          <p className="mt-1 text-xs text-muted-foreground">Listing date not announced · filed {formatIpoDate(filingDate)}</p>
        )}
      </div>
      <div className="shrink-0 text-end">
        <Badge variant={status === "listed" ? "outline" : "secondary"} className="capitalize">{status}</Badge>
      </div>
    </div>
  )
}

function ipoString(value: unknown) {
  if (typeof value !== "string") return ""
  const text = value.trim()
  return text.startsWith("This field is available") ? "" : text
}

function formatIpoDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return value
  return getDateTimeFormatter("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(`${value}T12:00:00Z`))
}

function ipoSourceDate(calendarDate: string, period: string) {
  const date = new Date(`${calendarDate}T12:00:00Z`)
  const value = Number.parseInt(period, 10)
  if (period.endsWith("D")) {
    date.setUTCDate(date.getUTCDate() - value)
  } else {
    const day = date.getUTCDate()
    date.setUTCDate(1)
    date.setUTCMonth(date.getUTCMonth() - value)
    const lastDay = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0)).getUTCDate()
    date.setUTCDate(Math.min(day, lastDay))
  }
  return date.toISOString().slice(0, 10)
}

function getIpoCalendarDays(
  month: Date,
  rows: IpoRecord[],
  period: string
) {
  const first = new Date(Date.UTC(month.getUTCFullYear(), month.getUTCMonth(), 1))
  const count = new Date(Date.UTC(month.getUTCFullYear(), month.getUTCMonth() + 1, 0)).getUTCDate()
  const byDate = new Map<string, IpoRecord[]>()
  for (const row of rows) {
    const date = ipoString(row.listing_date)
    if (!date) continue
    const dateRows = byDate.get(date) ?? []
    dateRows.push(row)
    byDate.set(date, dateRows)
  }
  return [
    ...Array.from({ length: first.getUTCDay() }, (_, index) => ({ date: `empty-${index}`, day: null, rows: [] as IpoRecord[] })),
    ...Array.from({ length: count }, (_, index) => {
      const date = new Date(Date.UTC(month.getUTCFullYear(), month.getUTCMonth(), index + 1)).toISOString().slice(0, 10)
      const sourceDate = ipoSourceDate(date, period)
      return { date, day: index + 1, rows: byDate.get(sourceDate) ?? [] }
    }),
  ]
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
