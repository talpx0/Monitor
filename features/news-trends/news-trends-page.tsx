"use client"

import { useCallback, useEffect, useMemo, useState } from "react"
import type { NarrativeRadarData } from "@/lib/narrative-radar-types"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { HeaderPortal } from "@/kit/shell/header-portal"

type Period = 7 | 30 | 90
type SortKey = "industry" | "todayInterval" | "averageInterval"
type SortDirection = "asc" | "desc"
const PERIODS: Period[] = [7, 30, 90]

function SortHeader({
  label,
  sortKey,
  currentKey,
  direction,
  onClick,
  align = "right",
}: {
  label: string
  sortKey: SortKey
  currentKey: SortKey
  direction: SortDirection
  onClick: (key: SortKey) => void
  align?: "left" | "right"
}) {
  const active = sortKey === currentKey
  return (
    <button
      type="button"
      aria-label={`Sort by ${label}${active ? `, ${direction === "asc" ? "ascending" : "descending"}` : ""}`}
      aria-pressed={active}
      onClick={() => onClick(sortKey)}
      className={`inline-flex items-center gap-1 font-medium hover:text-foreground ${align === "right" ? "justify-end text-right" : "text-left"}`}
    >
      {label}
      {active && <span aria-hidden="true">{direction === "asc" ? "↑" : "↓"}</span>}
    </button>
  )
}

function formatInterval(minutes: number | null | undefined) {
  if (minutes === undefined || minutes === null || !Number.isFinite(minutes)) return "—"
  if (minutes < 60) return `${minutes.toFixed(2)}m`
  if (minutes < 1_440) return `${(minutes / 60).toFixed(2)}h`
  return `${(minutes / 1_440).toFixed(2)}d`
}

function formatDate(value?: string) {
  if (!value) return "No daily snapshot yet"
  const [year, month, day] = value.split("-").map(Number)
  return new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" })
    .format(new Date(Date.UTC(year, month - 1, day)))
}

function IntervalTrend({ values }: { values: number[] }) {
  const width = 52
  const height = 24
  const inset = 2
  const finiteValues = values.filter(Number.isFinite)
  const minimum = Math.min(...finiteValues, 0.5)
  const maximum = Math.max(...finiteValues, 1.5)
  const range = Math.max(0.01, maximum - minimum)
  const points = finiteValues.map((value, index) => {
    const x = finiteValues.length < 2 ? width / 2 : inset + index * (width - inset * 2) / (finiteValues.length - 1)
    const y = inset + ((value - minimum) / range) * (height - inset * 2)
    return `${x},${y}`
  }).join(" ")

  if (!points) return <span className="block text-right text-muted-foreground" aria-label="No interval trend yet">—</span>

  return (
    <svg
      className="ml-auto block h-6 w-13 overflow-visible text-muted-foreground"
      viewBox={`0 0 ${width} ${height}`}
      role="img"
      aria-label={`Daily average publication intervals in minutes; shorter is higher intensity: ${finiteValues.map((value) => value.toFixed(2)).join(", ")}`}
    >
      <line x1="0" x2={width} y1={height / 2} y2={height / 2} stroke="currentColor" strokeOpacity="0.2" strokeDasharray="2 2" />
      <polyline points={points} fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" />
      {finiteValues.length > 0 && <circle cx={finiteValues.length < 2 ? width / 2 : width - inset} cy={inset + ((finiteValues.at(-1)! - minimum) / range) * (height - inset * 2)} r="2" className="fill-emerald-500" />}
    </svg>
  )
}

export function NewsTrendsPage() {
  const [data, setData] = useState<NarrativeRadarData | null>(null)
  const [period, setPeriod] = useState<Period>(7)
  const [sortKey, setSortKey] = useState<SortKey>("todayInterval")
  const [sortDirection, setSortDirection] = useState<SortDirection>("asc")
  const [error, setError] = useState("")
  const [loading, setLoading] = useState(true)

  const refresh = useCallback(async () => {
    try {
      const response = await fetch("/api/news-trends", { cache: "no-store" })
      if (!response.ok) throw new Error("Narrative intervals could not be loaded.")
      setData(await response.json() as NarrativeRadarData)
      setError("")
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Narrative intervals could not be loaded.")
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void refresh()
    const timer = window.setInterval(() => void refresh(), 60_000)
    return () => window.clearInterval(timer)
  }, [refresh])

  const rows = useMemo(() => {
    if (!data) return []
    const todaySnapshot = data.snapshots.find((snapshot) => snapshot.date === data.today)
    const baseline = data.snapshots.filter((snapshot) => snapshot.date < data.today).slice(-period)
    return data.topics.map((topic) => {
      const todayInterval = todaySnapshot?.intervals[topic.id]
      const baselineIntervals = baseline
        .map((snapshot) => snapshot.intervals[topic.id])
        .filter((interval): interval is number => interval !== null && interval !== undefined && Number.isFinite(interval))
      const averageInterval = baselineIntervals.length
        ? baselineIntervals.reduce((sum, interval) => sum + interval, 0) / baselineIntervals.length
        : undefined
      const trend = averageInterval === undefined
        ? []
        : [...baseline, ...(todaySnapshot ? [todaySnapshot] : [])]
            .map((snapshot) => snapshot.intervals[topic.id])
            .filter((interval): interval is number => interval !== null && interval !== undefined && Number.isFinite(interval))
      return {
        ...topic,
        todayInterval,
        averageInterval,
        trend,
      }
    }).sort((left, right) => {
      const leftValue = left[sortKey]
      const rightValue = right[sortKey]
      if (typeof leftValue === "number" && typeof rightValue === "number") {
        return (leftValue - rightValue) * (sortDirection === "asc" ? 1 : -1) || left.industry.localeCompare(right.industry)
      }
      if (typeof leftValue === "number") return -1
      if (typeof rightValue === "number") return 1
      const nameOrder = left.industry.localeCompare(right.industry)
      return sortKey === "industry" && sortDirection === "desc" ? -nameOrder : nameOrder
    })
  }, [data, period, sortDirection, sortKey])

  const groups = useMemo(() => {
    const grouped = new Map<string, typeof rows>()
    for (const row of rows) {
      const categoryRows = grouped.get(row.category) ?? []
      categoryRows.push(row)
      grouped.set(row.category, categoryRows)
    }
    return [...grouped.entries()]
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([category, categoryRows]) => ({ category, rows: categoryRows }))
  }, [rows])

  const changeSort = (key: SortKey) => {
    if (sortKey === key) setSortDirection((current) => current === "asc" ? "desc" : "asc")
    else {
      setSortKey(key)
      setSortDirection("asc")
    }
  }

  return (
    <main className="mx-auto flex w-full min-w-0 max-w-screen-2xl flex-col">
      <HeaderPortal>
        <ToggleGroup
          aria-label="Interval history period"
          value={[String(period)]}
          onValueChange={(value) => {
            if (value[0]) setPeriod(Number(value[0]) as Period)
          }}
          variant="default"
          spacing={0}
          className="shrink-0 bg-muted p-0.75 text-muted-foreground"
        >
          {PERIODS.map((value) => (
            <ToggleGroupItem
              key={value}
              value={String(value)}
              className="rounded-md! border-transparent px-1.5 py-0.5 text-sm text-foreground/60 aria-pressed:bg-card aria-pressed:text-foreground aria-pressed:shadow-sm data-pressed:bg-card data-pressed:text-foreground data-pressed:shadow-sm"
            >
              {value}D
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      </HeaderPortal>

        {groups.length > 0 ? (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {groups.map((group) => (
              <section key={group.category} aria-label={group.category} className="min-w-0 overflow-hidden rounded-xl border bg-card">
                <header className="flex items-center justify-between gap-3 border-b px-3 py-2.5">
                  <h3 className="min-w-0 truncate text-sm font-medium">{group.category}</h3>
                  <span className="shrink-0 rounded-full bg-muted px-2 py-0.5 text-xs font-medium text-muted-foreground" aria-label={`${group.rows.length} narratives`}>
                    {group.rows.length}
                  </span>
                </header>
                <div className="grid grid-cols-[minmax(0,1fr)_3.25rem_3.25rem_3.25rem] items-center gap-1.5 border-b px-3 py-2 text-[11px] text-muted-foreground">
                  <SortHeader label="Narrative" sortKey="industry" currentKey={sortKey} direction={sortDirection} onClick={changeSort} align="left" />
                  <SortHeader label="Today" sortKey="todayInterval" currentKey={sortKey} direction={sortDirection} onClick={changeSort} />
                  <SortHeader label={`${period}D`} sortKey="averageInterval" currentKey={sortKey} direction={sortDirection} onClick={changeSort} />
                  <span className="text-right font-medium">Trend</span>
                </div>
                <div className="px-3">
                  {group.rows.map((row) => {
                    return (
                      <div key={row.id} className="grid min-h-11 grid-cols-[minmax(0,1fr)_3.25rem_3.25rem_3.25rem] items-center gap-1.5 py-2 text-xs last:pb-2.5">
                        <Tooltip>
                          <TooltipTrigger className="min-w-0 cursor-pointer text-left text-pretty font-medium underline decoration-transparent underline-offset-2 hover:decoration-muted-foreground/50 focus-visible:decoration-muted-foreground/50">
                            {row.industry}
                          </TooltipTrigger>
                          <TooltipContent className="max-w-sm whitespace-normal wrap-break-word text-left leading-relaxed">
                            {row.narrative}
                          </TooltipContent>
                        </Tooltip>
                        <span className="text-right tabular-nums" title="Shorter publication intervals indicate higher narrative intensity">{formatInterval(row.todayInterval)}</span>
                        <span className="text-right text-muted-foreground tabular-nums" title="Shorter publication intervals indicate higher narrative intensity">{formatInterval(row.averageInterval)}</span>
                        <IntervalTrend values={row.trend} />
                      </div>
                    )
                  })}
                </div>
              </section>
            ))}
          </div>
        ) : !loading ? (
          <div className="px-6 py-12 text-center text-sm text-muted-foreground">{error || "No narratives are available."}</div>
        ) : null}

    </main>
  )
}
