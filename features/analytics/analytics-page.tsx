"use client"

import { ExpandIcon, RefreshCwIcon, RotateCcwIcon } from "lucide-react"
import { useCallback, useEffect, useMemo, useState } from "react"
import type * as echarts from "echarts"

import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { RatesChart } from "@/components/rates/rates-chart"
import { PageHeader } from "@/kit/ui-patterns/page-header"
import { Widget, WidgetHeader } from "@/kit/widgets/widget"
import {
  RATE_BY_ID,
  RATE_SERIES,
  TREASURY_IDS,
  type RatePayload,
  type RateUnit,
} from "@/lib/rates"

type WindowKey =
  "1M" | "3M" | "6M" | "YTD" | "1Y" | "3Y" | "5Y" | "MAX" | "CUSTOM"
const WINDOWS: WindowKey[] = ["1M", "3M", "6M", "YTD", "1Y", "3Y", "5Y", "MAX"]
const POLICY_IDS = RATE_SERIES.filter(
  (series) => series.group === "policy"
).map((series) => series.id)
const COLORS = [
  "#69a7ff",
  "#f7c66b",
  "#70d6a2",
  "#ef8fbd",
  "#a78bfa",
  "#f08b6d",
  "#65d2dc",
  "#d0df75",
  "#9aa4b2",
  "#e59cff",
  "#ff9f68",
  "#b5c7ff",
  "#d5a9a1",
]
const chartBase: echarts.EChartsOption = {
  backgroundColor: "transparent",
  textStyle: { fontFamily: "JetBrains Mono, monospace", color: "#9ca3af" },
  grid: { left: 48, right: 18, top: 26, bottom: 28 },
  tooltip: {
    trigger: "axis",
    backgroundColor: "#252525",
    borderColor: "#454545",
    textStyle: { color: "#ececec" },
  },
  legend: {
    type: "scroll",
    top: 0,
    textStyle: { color: "#a8a8a8", fontSize: 10 },
  },
  dataZoom: [
    { type: "inside" },
    {
      type: "slider",
      height: 14,
      bottom: 2,
      borderColor: "transparent",
      backgroundColor: "#303030",
      fillerColor: "#536d9c",
    },
  ],
}

function lastValue(payload: RatePayload | null, id: string) {
  return [...(payload?.series[id]?.observations ?? [])]
    .reverse()
    .find((observation) => observation.value !== null)
}
function dateFromWindow(windowKey: WindowKey) {
  const date = new Date()
  if (windowKey === "YTD") return `${date.getFullYear()}-01-01`
  const months: Record<string, number> = {
    "1M": 1,
    "3M": 3,
    "6M": 6,
    "1Y": 12,
    "3Y": 36,
    "5Y": 60,
  }
  if (months[windowKey]) date.setMonth(date.getMonth() - months[windowKey])
  return windowKey === "MAX" ? "0000-01-01" : date.toISOString().slice(0, 10)
}
function formatValue(value: number | null | undefined, unit: RateUnit) {
  if (value === null || value === undefined || !Number.isFinite(value))
    return "—"
  if (unit === "dollars")
    return `$${(value / 1_000_000).toLocaleString("en-US", { maximumFractionDigits: 1 })}M`
  return `${value.toFixed(unit === "index" ? 2 : 3)}${unit === "basis_points" ? " bp" : unit === "percent" ? "%" : ""}`
}
function seriesPoints(
  payload: RatePayload,
  id: string,
  start: string,
  end?: string
) {
  return (payload.series[id]?.observations ?? [])
    .filter(
      (point) =>
        point.date >= start &&
        (!end || point.date <= end) &&
        point.value !== null
    )
    .map((point) => [point.date, point.value])
}
function optionForLines(
  payload: RatePayload,
  ids: string[],
  start: string,
  unit: RateUnit,
  end?: string
): echarts.EChartsOption {
  return {
    ...chartBase,
    yAxis: {
      type: "value",
      axisLabel: {
        color: "#8d949e",
        formatter: (value: number) =>
          unit === "dollars" ? `${Math.round(value / 1e6)}M` : value.toFixed(2),
      },
      splitLine: { lineStyle: { color: "#343434" } },
    },
    xAxis: {
      type: "time",
      axisLabel: { color: "#8d949e" },
      axisLine: { lineStyle: { color: "#454545" } },
    },
    series: ids
      .filter((id) => payload.series[id])
      .map((id, index) => ({
        name: payload.series[id].config.label,
        type: "line",
        showSymbol: false,
        connectNulls: false,
        lineStyle: { width: 1.6, color: COLORS[index % COLORS.length] },
        itemStyle: { color: COLORS[index % COLORS.length] },
        data: seriesPoints(payload, id, start, end),
      })),
  }
}
function curvePoint(payload: RatePayload | null, id: string, target?: string) {
  const values = (payload?.series[id]?.observations ?? []).filter(
    (point) => point.value !== null && (!target || point.date <= target)
  )
  return values.at(-1)?.value ?? null
}
function curveSlopeChange(
  payload: RatePayload,
  longId: string,
  shortId: string,
  earlier?: string,
  target?: string
) {
  const currentLong = curvePoint(payload, longId, target)
  const currentShort = curvePoint(payload, shortId, target)
  const earlierLong = curvePoint(payload, longId, earlier)
  const earlierShort = curvePoint(payload, shortId, earlier)
  if (
    currentLong === null ||
    currentShort === null ||
    earlierLong === null ||
    earlierShort === null
  )
    return null
  return {
    current: (currentLong - currentShort) * 100,
    change: (currentLong - currentShort - earlierLong + earlierShort) * 100,
    long: currentLong * 100,
    short: currentShort * 100,
    earlierLong: earlierLong * 100,
    earlierShort: earlierShort * 100,
  }
}
function segmentRegime(
  detail:
    | {
        change: number
        long: number
        short: number
        earlierLong: number
        earlierShort: number
      }
    | null
    | undefined
) {
  if (!detail || Math.abs(detail.change) <= 2) return "Mixed / unchanged"
  const bull =
    (detail.long - detail.earlierLong + detail.short - detail.earlierShort) /
      2 <
    0
  return `${bull ? "Bull" : "Bear"} ${detail.change > 0 ? "steepening" : "flattening"}`
}
function signedBp(value: number) {
  return `${value >= 0 ? "+" : "−"}${Math.abs(value).toFixed(0)} bp`
}
function curveOption(
  payload: RatePayload,
  target?: string,
  compare?: string
): echarts.EChartsOption {
  const names = TREASURY_IDS.map((id) => RATE_BY_ID[id].label)
  const latest = TREASURY_IDS.map((id) => curvePoint(payload, id, target))
  const compared = compare
    ? TREASURY_IDS.map((id) => curvePoint(payload, id, compare))
    : []
  return {
    ...chartBase,
    dataZoom: [],
    legend: {
      ...chartBase.legend,
      data: [
        target ? `Curve · ${target}` : "Latest",
        compare ? `Curve · ${compare}` : "",
      ],
    },
    xAxis: {
      type: "category",
      data: names,
      axisLabel: { color: "#a8a8a8" },
      axisLine: { lineStyle: { color: "#454545" } },
    },
    yAxis: {
      type: "value",
      axisLabel: {
        color: "#8d949e",
        formatter: (value: number) => `${value.toFixed(2)}%`,
      },
      splitLine: { lineStyle: { color: "#343434" } },
    },
    series: [
      {
        name: target ? `Curve · ${target}` : "Latest",
        type: "line",
        data: latest,
        symbol: "circle",
        symbolSize: 7,
        lineStyle: { width: 2, color: "#69a7ff" },
        itemStyle: { color: "#69a7ff" },
      },
      ...(compare
        ? [
            {
              name: `Curve · ${compare}`,
              type: "line" as const,
              data: compared,
              symbol: "none",
              lineStyle: {
                width: 1.5,
                type: "dashed" as const,
                color: "#f7c66b",
              },
            },
          ]
        : []),
    ],
  }
}
function movement(payload: RatePayload, earlier: string) {
  const longChange = curveSlopeChange(payload, "DGS30", "DGS2", earlier)?.change
  const frontChange = curveSlopeChange(
    payload,
    "DGS2",
    "DGS3MO",
    earlier
  )?.change
  if (
    longChange === null ||
    longChange === undefined ||
    frontChange === null ||
    frontChange === undefined
  )
    return "Mixed / unchanged"
  if (Math.abs(longChange) < 0.02 && Math.abs(frontChange) < 0.02)
    return "Mixed / unchanged"
  if (longChange < 0 && frontChange < 0) return "Bull flattening"
  if (longChange < 0 || frontChange < 0) return "Bull steepening"
  if (longChange > 0 && frontChange > 0) return "Bear flattening"
  if (longChange > 0 || frontChange > 0) return "Bear steepening"
  return "Mixed / unchanged"
}
function MetricStrip({ payload }: { payload: RatePayload | null }) {
  const ids = ["EFFR", "SOFR", "IORB", "DGS10", "DGS2", "STLFSI4"]
  return (
    <div className="grid grid-cols-2 gap-px overflow-hidden rounded-xl bg-border sm:grid-cols-3 lg:grid-cols-6">
      {ids.map((id) => {
        const item = RATE_BY_ID[id]
        const latest = lastValue(payload, id)
        return (
          <div key={id} className="bg-card px-4 py-3">
            <div className="text-[10px] uppercase tracking-wider text-muted-foreground">
              {item.label}
            </div>
            <div className="mt-1 font-mono text-lg tabular-nums">
              {formatValue(latest?.value, item.unit)}
            </div>
            <div className="font-mono text-[10px] text-muted-foreground">
              {latest?.date ?? "Unavailable"}
            </div>
          </div>
        )
      })}
    </div>
  )
}
function CardTitle({ title, caption }: { title: string; caption?: string }) {
  return (
    <div>
      <div className="text-sm font-medium">{title}</div>
      {caption && (
        <div className="mt-0.5 text-xs text-muted-foreground">{caption}</div>
      )}
    </div>
  )
}

export function AnalyticsPage() {
  const [payload, setPayload] = useState<RatePayload | null>(null)
  const [loading, setLoading] = useState(true)
  const [range, setRange] = useState<WindowKey>("1Y")
  const [customStart, setCustomStart] = useState(dateFromWindow("1Y"))
  const [customEnd, setCustomEnd] = useState(
    new Date().toISOString().slice(0, 10)
  )
  const [selected, setSelected] = useState<string[]>(POLICY_IDS)
  const [curveCompare, setCurveCompare] = useState("1M")
  const [fullScreen, setFullScreen] = useState<string | null>(null)
  const refresh = useCallback(async () => {
    setLoading(true)
    try {
      const response = await fetch("/api/rates", { cache: "no-store" })
      if (!response.ok) throw new Error("Unable to load FRED data")
      setPayload(await response.json())
    } finally {
      setLoading(false)
    }
  }, [])
  useEffect(() => {
    const initial = window.setTimeout(refresh, 0)
    const timer = window.setInterval(refresh, 900_000)
    return () => {
      window.clearTimeout(initial)
      window.clearInterval(timer)
    }
  }, [refresh])
  const start = range === "CUSTOM" ? customStart : dateFromWindow(range)
  const end = range === "CUSTOM" ? customEnd : undefined
  const policyOption = useMemo(
    () =>
      payload ? optionForLines(payload, selected, start, "percent", end) : {},
    [payload, selected, start, end]
  )
  const treasuryOption = useMemo(
    () =>
      payload
        ? optionForLines(payload, TREASURY_IDS, start, "percent", end)
        : {},
    [payload, start, end]
  )
  const curveDate = useMemo(
    () => (payload ? lastValue(payload, "DGS10")?.date : undefined),
    [payload]
  )
  const compareDate = useMemo(() => {
    if (!curveDate) return undefined
    if (curveCompare === "CUSTOM") return customEnd
    const date = new Date(`${curveDate}T12:00:00`)
    date.setMonth(
      date.getMonth() -
        (
          { "1W": 0.25, "1M": 1, "3M": 3, "6M": 6, "1Y": 12 } as Record<
            string,
            number
          >
        )[curveCompare]
    )
    return date.toISOString().slice(0, 10)
  }, [curveDate, curveCompare, customEnd])
  const curveRegimeDetails = useMemo(() => {
    if (!payload || !compareDate) return null
    return {
      front: curveSlopeChange(
        payload,
        "DGS2",
        "DGS3MO",
        compareDate,
        curveDate
      ),
      belly: curveSlopeChange(payload, "DGS5", "DGS2", compareDate, curveDate),
      intermediate: curveSlopeChange(
        payload,
        "DGS10",
        "DGS5",
        compareDate,
        curveDate
      ),
      long: curveSlopeChange(payload, "DGS30", "DGS10", compareDate, curveDate),
      benchmark: curveSlopeChange(
        payload,
        "DGS10",
        "DGS2",
        compareDate,
        curveDate
      ),
    }
  }, [payload, compareDate, curveDate])
  const spreadDefinitions = [
    ["EFFR − IORB", "EFFR", "IORB"],
    ["SOFR − IORB", "SOFR", "IORB"],
    ["SOFR − EFFR", "SOFR", "EFFR"],
    ["10Y − 2Y", "DGS10", "DGS2"],
    ["10Y − 3M", "DGS10", "DGS3MO"],
    ["30Y − 10Y", "DGS30", "DGS10"],
    ["5Y − 2Y", "DGS5", "DGS2"],
    ["2Y − EFFR", "DGS2", "EFFR"],
  ] as const
  const spreadAt = (a: string, b: string, date?: string) => {
    const av = curvePoint(payload, a, date)
    const bv = curvePoint(payload, b, date)
    return av !== null && bv !== null ? (av - bv) * 100 : null
  }
  const priorDate = (days: number) => {
    const date = new Date()
    date.setDate(date.getDate() - days)
    return date.toISOString().slice(0, 10)
  }
  const spreadRows = payload
    ? spreadDefinitions.map(([label, a, b]) => {
        const value = spreadAt(a, b)
        return {
          label,
          value,
          daily:
            value === null
              ? null
              : value - (spreadAt(a, b, priorDate(1)) ?? value),
          weekly:
            value === null
              ? null
              : value - (spreadAt(a, b, priorDate(7)) ?? value),
          monthly:
            value === null
              ? null
              : value - (spreadAt(a, b, priorDate(30)) ?? value),
        }
      })
    : []
  return (
    <div className="flex flex-col gap-6 p-4 sm:p-6 lg:p-8">
      <PageHeader
        title="U.S. Rates & Liquidity"
        meta={
          <span className="rounded-full bg-primary/15 px-2 py-1 text-[10px] font-medium uppercase tracking-wider text-primary">
            Latest Published Data
          </span>
        }
        description="FRED observations for policy, funding, Treasury, credit and liquidity markets. Displayed in America/New_York."
        actions={
          <Button
            variant="outline"
            size="sm"
            onClick={refresh}
            disabled={loading}
          >
            <RefreshCwIcon className={loading ? "animate-spin" : ""} /> Refresh
          </Button>
        }
      />
      <MetricStrip payload={payload} />
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex flex-wrap gap-1 rounded-lg bg-muted p-1">
          {WINDOWS.map((item) => (
            <button
              key={item}
              className={`rounded-md px-3 py-1.5 font-mono text-xs ${range === item ? "bg-card text-foreground shadow-sm" : "text-muted-foreground"}`}
              onClick={() => setRange(item)}
            >
              {item}
            </button>
          ))}
          <button
            className={`rounded-md px-3 py-1.5 font-mono text-xs ${range === "CUSTOM" ? "bg-card text-foreground shadow-sm" : "text-muted-foreground"}`}
            onClick={() => setRange("CUSTOM")}
          >
            Custom
          </button>
        </div>
        {range === "CUSTOM" && (
          <>
            <input
              type="date"
              aria-label="Custom range start date"
              value={customStart}
              onChange={(event) => setCustomStart(event.target.value)}
              className="h-8 rounded-md border bg-background px-2 font-mono text-xs"
            />
            <span className="text-xs text-muted-foreground">to</span>
            <input
              type="date"
              aria-label="Custom range end date"
              value={customEnd}
              onChange={(event) => setCustomEnd(event.target.value)}
              className="h-8 rounded-md border bg-background px-2 font-mono text-xs"
            />
          </>
        )}
        <span className="ml-auto font-mono text-[10px] text-muted-foreground">
          Auto-refresh 15m · Last successful refresh{" "}
          {payload
            ? new Date(payload.refreshedAt).toLocaleTimeString("en-US", {
                timeZone: "America/New_York",
              })
            : "—"}
        </span>
      </div>
      <section className="grid gap-4 xl:grid-cols-2">
        <Widget className={fullScreen === "policy" ? "fixed inset-4 z-50" : ""}>
          <WidgetHeader
            title={
              <CardTitle
                title="Policy & funding rates"
                caption="Toggle series · percent per annum"
              />
            }
            action={
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label="Fullscreen policy chart"
                onClick={() =>
                  setFullScreen(fullScreen === "policy" ? null : "policy")
                }
              >
                <ExpandIcon />
              </Button>
            }
          />
          <div className="flex flex-wrap gap-1 px-5">
            {POLICY_IDS.map((id) => (
              <button
                key={id}
                onClick={() =>
                  setSelected((items) =>
                    items.includes(id)
                      ? items.filter((item) => item !== id)
                      : [...items, id]
                  )
                }
                className={`rounded-full border px-2 py-1 font-mono text-[10px] ${selected.includes(id) ? "border-primary/50 bg-primary/15 text-foreground" : "border-border text-muted-foreground"}`}
              >
                {RATE_BY_ID[id].label}
              </button>
            ))}
          </div>
          <RatesChart option={policyOption} className="h-[360px]" />
        </Widget>
        <Widget
          className={fullScreen === "treasury" ? "fixed inset-4 z-50" : ""}
        >
          <WidgetHeader
            title={
              <CardTitle
                title="Treasury yields over time"
                caption="Daily constant maturity rates"
              />
            }
            action={
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label="Fullscreen treasury chart"
                onClick={() =>
                  setFullScreen(fullScreen === "treasury" ? null : "treasury")
                }
              >
                <ExpandIcon />
              </Button>
            }
          />
          <RatesChart option={treasuryOption} className="h-[410px]" />
        </Widget>
      </section>
      <section className="grid gap-4 xl:grid-cols-2">
        <div className="contents">
          <Widget>
            <WidgetHeader
              title={
                <CardTitle
                  title="Treasury yield curve"
                  caption="Latest common observation date"
                />
              }
              action={
                <div
                  className="flex flex-wrap items-center justify-end gap-2"
                  role="group"
                  aria-label="Yield curve comparison period"
                >
                  <div className="flex gap-1 rounded-lg bg-muted p-1">
                    {["1W", "1M", "3M", "6M", "1Y", "CUSTOM"].map((period) => (
                      <button
                        key={period}
                        type="button"
                        onClick={() => setCurveCompare(period)}
                        className={`rounded-md px-2 py-1.5 font-mono text-[10px] transition-colors ${curveCompare === period ? "bg-card text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"}`}
                      >
                        {period === "CUSTOM" ? "Custom" : period}
                      </button>
                    ))}
                  </div>
                  {curveCompare === "CUSTOM" && (
                    <div className="flex items-center gap-1">
                      <input
                        type="date"
                        aria-label="Custom comparison start date"
                        value={customStart}
                        onChange={(event) => setCustomStart(event.target.value)}
                        className="h-8 rounded-md border bg-background px-2 font-mono text-xs"
                      />
                      <span className="text-xs text-muted-foreground">to</span>
                      <input
                        type="date"
                        aria-label="Custom comparison end date"
                        value={customEnd}
                        onChange={(event) => setCustomEnd(event.target.value)}
                        className="h-8 rounded-md border bg-background px-2 font-mono text-xs"
                      />
                    </div>
                  )}
                </div>
              }
            />
            <RatesChart
              option={
                payload ? curveOption(payload, curveDate, compareDate) : {}
              }
              className="h-[370px]"
            />
          </Widget>
          <Card className="p-5">
            <div className="flex items-center justify-between gap-3">
              <div className="text-sm font-medium">Curve regime</div>
              <div className="text-xs text-muted-foreground">
                {curveCompare === "CUSTOM"
                  ? `${customStart} – ${customEnd}`
                  : `${curveCompare} comparison`}
              </div>
            </div>
            <div className="mt-4 divide-y divide-border rounded-lg bg-muted px-3">
              {(
                [
                  ["Short end", "2Y − 3M", curveRegimeDetails?.front],
                  ["Belly", "5Y − 2Y", curveRegimeDetails?.belly],
                  [
                    "Intermediate",
                    "10Y − 5Y",
                    curveRegimeDetails?.intermediate,
                  ],
                  ["Long end", "30Y − 10Y", curveRegimeDetails?.long],
                  ["Benchmark", "10Y − 2Y", curveRegimeDetails?.benchmark],
                ] as const
              ).map(([label, formula, detail]) => {
                const values = detail as
                  | {
                      change: number
                      long: number
                      short: number
                      earlierLong: number
                      earlierShort: number
                    }
                  | null
                  | undefined
                const regime = segmentRegime(values)
                const regimeColor =
                  regime === "Bull flattening"
                    ? "text-success"
                    : regime === "Bull steepening"
                      ? "text-info"
                      : regime === "Bear flattening"
                        ? "text-destructive"
                        : regime === "Bear steepening"
                          ? "text-warning"
                          : "text-muted-foreground"
                const [shortLabel, longLabel] = formula.split(" − ")
                return (
                  <div
                    key={formula}
                    className="grid gap-3 py-4 sm:grid-cols-[1fr_auto]"
                  >
                    <div>
                      <div className="text-xs text-muted-foreground">
                        {label} · {formula}
                      </div>
                      <div className="mt-2 flex gap-4 font-mono text-sm tabular-nums">
                        <span>
                          {shortLabel}{" "}
                          {values
                            ? signedBp(values.short - values.earlierShort)
                            : "—"}
                        </span>
                        <span>
                          {longLabel}{" "}
                          {values
                            ? signedBp(values.long - values.earlierLong)
                            : "—"}
                        </span>
                      </div>
                    </div>
                    <div className="text-left sm:text-right">
                      <div className={`font-mono text-sm ${regimeColor}`}>
                        {regime}
                      </div>
                      <div className="mt-1 text-xs text-muted-foreground">
                        Δ Spread: {values ? signedBp(values.change) : "—"}
                      </div>
                    </div>
                  </div>
                )
              })}
            </div>
          </Card>
        </div>
      </section>
      <section className="grid gap-4 xl:grid-cols-[1.4fr_.6fr]">
        <Widget>
          <WidgetHeader
            title={
              <CardTitle
                title="Spread monitor"
                caption="Date-aligned · basis points"
              />
            }
          />
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b text-left text-xs text-muted-foreground">
                  <th className="px-5 py-3 font-medium">Spread</th>
                  <th className="px-3 py-3 text-right font-medium">Latest</th>
                  <th className="px-3 py-3 text-right font-medium">1D</th>
                  <th className="px-3 py-3 text-right font-medium">1W</th>
                  <th className="px-3 py-3 text-right font-medium">1M</th>
                  <th className="px-5 py-3 text-right font-medium">Date</th>
                </tr>
              </thead>
              <tbody>
                {spreadRows.map((row) => (
                  <tr key={row.label} className="border-b last:border-0">
                    <td className="px-5 py-3">{row.label}</td>
                    {[row.value, row.daily, row.weekly, row.monthly].map(
                      (value, index) => (
                        <td
                          key={index}
                          className="px-3 py-3 text-right font-mono tabular-nums"
                        >
                          {value === null
                            ? "—"
                            : `${value.toFixed(1)}${index ? "" : " bp"}`}
                        </td>
                      )
                    )}
                    <td className="px-5 py-3 text-right font-mono text-xs text-muted-foreground">
                      {lastValue(
                        payload,
                        spreadDefinitions.find(
                          (item) => item[0] === row.label
                        )?.[1] ?? ""
                      )?.date ?? "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Widget>
        <Widget>
          <WidgetHeader
            title={
              <CardTitle
                title="Credit & liquidity"
                caption="Latest observation by unit"
              />
            }
          />
          <div className="grid grid-cols-2 gap-3 px-5 pb-5">
            {RATE_SERIES.filter(
              (item) => item.group === "credit" || item.group === "liquidity"
            ).map((item) => {
              const latest = lastValue(payload, item.id)
              return (
                <div key={item.id} className="rounded-lg bg-muted p-3">
                  <div className="text-[10px] leading-4 text-muted-foreground">
                    {item.label}
                  </div>
                  <div className="mt-1 font-mono text-sm tabular-nums">
                    {formatValue(latest?.value, item.unit)}
                  </div>
                  <div className="font-mono text-[9px] text-muted-foreground">
                    {latest?.date ?? "—"}
                  </div>
                </div>
              )
            })}
          </div>
        </Widget>
      </section>
      <div className="flex items-center gap-2 text-[10px] text-muted-foreground">
        <RotateCcwIcon className="size-3" /> Missing observations are left
        blank; no interpolation. Source: Federal Reserve Bank of St. Louis FRED
        API v1. Units are preserved by series.
      </div>
    </div>
  )
}
