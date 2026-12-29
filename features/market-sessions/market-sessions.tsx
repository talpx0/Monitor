"use client"

import { useEffect, useMemo, useState, useSyncExternalStore } from "react"

import { Gantt } from "@/components/reui/gantt/gantt"
import type { GanttEvent, GanttResource } from "@/components/reui/gantt/gantt-types"
import {
  GanttNav,
  GanttNavNext,
  GanttNavPrev,
  GanttScaleSwitcher,
  GanttNavToday,
  GanttTitle,
} from "@/components/reui/gantt/gantt-nav"
import { GanttView } from "@/components/reui/gantt/gantt-view"
import { Skeleton } from "@/components/ui/skeleton"
import { cn } from "@/lib/utils"
import { getDateTimeFormatter } from "@/lib/intl-formatters"

import { MARKET_METADATA, type MarketCalendarId } from "./metadata"
import { StockScreener } from "./stock-screener"
import {
  dateInTimeZone,
  formatClock,
  formatDay,
  localDayWindow,
  scheduledStatus,
  sessionsForLocalDay,
  shiftLocalDate,
  type MarketCalendarData,
  type VisibleSession,
} from "./time"

type MarketSessionEventData = {
  calendarId: MarketCalendarId
  kind: "regular" | "break"
  sourceDate: string
  title: string
}

let clockSnapshot = 0
const clockListeners = new Set<() => void>()
let clockTimer: ReturnType<typeof setInterval> | undefined

function subscribeClock(listener: () => void) {
  clockListeners.add(listener)
  if (!clockTimer) {
    clockSnapshot = Date.now()
    clockTimer = setInterval(() => {
      clockSnapshot = Date.now()
      clockListeners.forEach((notify) => notify())
    }, 60_000)
  }
  return () => {
    clockListeners.delete(listener)
    if (clockListeners.size === 0 && clockTimer) {
      clearInterval(clockTimer)
      clockTimer = undefined
    }
  }
}

function getClockSnapshot() {
  return clockSnapshot
}

function useMinuteClock() {
  return useSyncExternalStore(subscribeClock, getClockSnapshot, () => 0)
}

function dateForZone(now: number, zone: string): string {
  const [year, month, day] = dateInTimeZone(now, zone).split("-").map(Number)
  return [year, String(month).padStart(2, "0"), String(day).padStart(2, "0")].join("-")
}

function dateFromCalendarKey(value: string): Date {
  const [year, month, day] = value.split("-").map(Number)
  return new Date(year, month - 1, day)
}

function flagEmoji(countryCode: string) {
  return String.fromCodePoint(...[...countryCode.toUpperCase()].map((letter) => 127397 + letter.charCodeAt(0)))
}

function relativeTime(target: number, now: number) {
  const minutes = Math.max(0, Math.ceil((target - now) / 60_000))
  const hours = Math.floor(minutes / 60)
  const remainder = minutes % 60
  if (hours > 0) return `${hours}h ${String(remainder).padStart(2, "0")}m`
  return `${remainder}m`
}

function sessionTitle(session: VisibleSession, timeZone: string) {
  const metadata = MARKET_METADATA[session.calendarId]
  const formatter = getDateTimeFormatter("en-US", {
    timeZone,
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZoneName: "short",
  })
  return `${metadata.fullName} · scheduled regular session\n${formatter.format(session.open)} – ${formatter.format(session.close)}`
}

function MarketStatus({
  calendarId,
  sessions,
  date,
  timeZone,
}: {
  calendarId: MarketCalendarId
  sessions: VisibleSession[]
  date: string
  timeZone: string
}) {
  const now = useMinuteClock()
  const metadata = MARKET_METADATA[calendarId]
  const currentSessions = sessions.filter((session) => session.calendarId === calendarId)
  const today = !!now && dateForZone(now, timeZone) === date
  const status = scheduledStatus(currentSessions, now, timeZone)
  const label = today ? status.label : currentSessions.length > 0 ? "Scheduled" : "Closed"
  const sessionRanges = [...new Set(currentSessions.map((session) => `${formatClock(session.open, timeZone)} – ${formatClock(session.close, timeZone)}`))]
  const detail = today
    ? status.nextChangeAt
      ? `${status.detail} · ${relativeTime(status.nextChangeAt, now)}`
      : status.detail
    : sessionRanges.length > 0
      ? sessionRanges.join(" · ")
      : "No scheduled session"
  const state = today ? status.state : currentSessions.length > 0 ? "upcoming" : "closed"

  return (
    <span className="ms-auto flex min-w-0 items-center gap-2 text-right" title={`${metadata.fullName}: ${label}. ${detail}`}>
      <i aria-hidden className={cn("size-2 shrink-0 rounded-full", state === "open" ? "bg-success" : state === "upcoming" ? "bg-warning" : "bg-muted-foreground/60")} />
      <span className="min-w-0 truncate text-xs text-muted-foreground">{currentSessions.length === 0 ? "No scheduled session" : detail}</span>
      <span className="sr-only">Scheduled status only, not live exchange status.</span>
    </span>
  )
}

function MarketSessionsSkeleton() {
  const ids = Object.keys(MARKET_METADATA) as MarketCalendarId[]
  const rowCount = ids.length + 1
  const viewHeightRem = 4 + ids.length * 1.75 + 0.625

  return (
    <section
      className="relative flex min-h-0 flex-col overflow-hidden rounded-xl border bg-card shadow-(--surface-shadow)"
      // Match Gantt's auto-height rows: it includes the bottom spacer after
      // the market rows, plus the nav, border, and one-pixel view allowance.
      style={{ height: `calc(${viewHeightRem + 1.75}rem + 45.25px)` }}
      aria-label="Loading market sessions"
      aria-busy="true"
    >
      <div className="flex shrink-0 flex-wrap items-center gap-2 border-b px-3 py-2">
        <Skeleton className="h-7 w-14 rounded-lg" />
        <Skeleton className="h-7 w-16 rounded-lg" />
        <Skeleton className="size-7 rounded-lg" />
        <Skeleton className="size-7 rounded-lg" />
        <Skeleton className="h-5 w-48" />
      </div>
      <div className="flex min-h-0 flex-1 overflow-hidden">
        <div className="flex w-75 min-w-55 shrink-0 flex-col border-e">
          <div className="h-16 shrink-0 border-b bg-card" />
          <div className="grid min-h-0 flex-1" style={{ gridTemplateRows: `repeat(${rowCount}, 1.75rem)` }}>
            {Array.from({ length: rowCount }, (_, index) => index < ids.length ? (
              <div key={ids[index]} className="flex min-h-0 items-center gap-3 border-b px-3">
                <Skeleton className="size-4 shrink-0 rounded-full" />
                <Skeleton className="h-4 w-16" />
                <Skeleton className="ms-auto h-3 w-24 max-w-1/2" />
              </div>
            ) : <div key="bottom-spacer" aria-hidden="true" className="border-b" />)}
          </div>
        </div>
        <div className="min-w-0 flex-1 overflow-x-auto overflow-y-hidden">
          <div className="flex h-full min-w-360 flex-col">
            <div className="h-16 shrink-0 border-b bg-card">
              <div className="flex h-8 items-center border-b px-3">
                <Skeleton className="h-3 w-28" />
              </div>
              <div className="grid h-8 grid-cols-12 items-center" aria-hidden="true">
                {Array.from({ length: 12 }, (_, tick) => (
                  <Skeleton key={tick} className="mx-auto h-3 w-8" />
                ))}
              </div>
            </div>
            <div className="grid min-h-0 flex-1" style={{ gridTemplateRows: `repeat(${rowCount}, 1.75rem)` }}>
              {Array.from({ length: rowCount }, (_, index) => index < ids.length ? (
                <div key={ids[index]} className="relative min-h-0 border-b">
                  <div className="pointer-events-none absolute inset-0 grid" style={{ gridTemplateColumns: "repeat(12, minmax(0, 1fr))" }} aria-hidden>
                    {Array.from({ length: 12 }, (_, tick) => <span key={tick} className="border-s border-dashed border-border/60" />)}
                  </div>
                </div>
              ) : <div key="bottom-spacer" aria-hidden="true" className="relative min-h-0 border-b" />)}
            </div>
          </div>
        </div>
      </div>
      <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 bottom-0 z-40 h-4 border-t bg-card" />
    </section>
  )
}

export function MarketSessions() {
  const [mounted, setMounted] = useState(false)
  const [timeZone, setTimeZone] = useState("")
  const [date, setDate] = useState("")
  const [calendars, setCalendars] = useState<MarketCalendarData | null>(null)

  useEffect(() => {
    let cancelled = false
    void fetch("/api/published-data?path=market-session%2Fmarket-calendars.json", { cache: "no-store" })
      .then(async (response) => {
        if (!response.ok) throw new Error("Market calendars could not be loaded.")
        return response.json() as Promise<MarketCalendarData>
      })
      .then((value) => { if (!cancelled) setCalendars(value) })
      .catch(() => { if (!cancelled) setCalendars(null) })
    return () => { cancelled = true }
  }, [])

  useEffect(() => {
    const timeout = window.setTimeout(() => {
      const safeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC"
      setTimeZone(safeZone)
      setDate(dateForZone(Date.now(), safeZone))
      setMounted(true)
    }, 0)
    return () => window.clearTimeout(timeout)
  }, [])

  const sessions = useMemo(
    () => mounted && date && timeZone && calendars ? sessionsForLocalDay(date, timeZone, calendars) : [],
    [calendars, date, mounted, timeZone]
  )
  const monthSessions = useMemo(() => {
    if (!mounted || !date || !timeZone || !calendars) return []
    const [year, month, day] = date.split("-").map(Number)
    const weekday = new Date(Date.UTC(year, month - 1, day)).getUTCDay()
    const weekStart = shiftLocalDate(date, -weekday)
    const unique = new Map<string, VisibleSession>()
    // Keep enough scheduled events in memory for a full month of timeline navigation.
    for (let offset = 0; offset < 35; offset += 1) {
      for (const session of sessionsForLocalDay(shiftLocalDate(weekStart, offset), timeZone, calendars)) {
        unique.set(`${session.calendarId}:${session.sourceDate}`, session)
      }
    }
    return [...unique.values()].sort((a, b) => a.open - b.open)
  }, [calendars, date, mounted, timeZone])
  const resources = useMemo<GanttResource[]>(
    () => [
      ...(Object.keys(MARKET_METADATA) as MarketCalendarId[]).map((id) => ({
        id,
        title: MARKET_METADATA[id].shortName,
        scheduleMode: "single" as const,
      })),
    ],
    []
  )
  const events = useMemo<GanttEvent<MarketSessionEventData>[]>(() => monthSessions.flatMap((session) => {
    const metadata = MARKET_METADATA[session.calendarId]
    return session.segments.map((segment, index) => {
      const title = segment.kind === "break"
        ? `${metadata.fullName} · intraday break · ${formatClock(segment.start, timeZone, true)} – ${formatClock(segment.end, timeZone, true)}`
        : sessionTitle(session, timeZone)
      return {
        id: `${session.calendarId}-${session.sourceDate}-${segment.kind}-${index}`,
        title,
        start: new Date(segment.start),
        end: new Date(segment.end),
        resourceId: session.calendarId,
        color: segment.kind === "regular" ? "var(--chart-2)" : "var(--muted-foreground)",
        readOnly: true,
        data: { calendarId: session.calendarId, kind: segment.kind, sourceDate: session.sourceDate, title },
      }
    })
  }), [monthSessions, timeZone])

  if (!mounted || !date || !timeZone || !calendars) return <MarketSessionsSkeleton />

  return (
    <>
      <Gantt
        aria-label="Market sessions timeline"
        className="flex h-fit min-h-0 w-full shrink-0 flex-col overflow-hidden rounded-xl border bg-card text-sm shadow-(--surface-shadow)"
        date={dateFromCalendarKey(date)}
        onDateChange={(nextDate) => setDate(dateForZone(nextDate.getTime(), timeZone))}
        defaultScale="day"
        initialCenter="start"
        defaultZoom={1}
        timeZone={timeZone}
        resources={resources}
        events={events}
        interval={120}
        nowIndicator
        offDays={false}
        offscreenIndicators={false}
        zoomControl={false}
        wheelZoom={false}
        scrollbars="custom"
        infiniteScroll
        rowCheckboxes={false}
        autoHeight
        bottomSpacer
        treePanel={{ width: 300, minWidth: 220, maxWidth: 520, resizable: true, nameColumnWidth: 220, nameCellPadding: false }}
        metrics={{ laneHeight: 1.25, minRowHeight: 1.75, rowPadding: 0.25, unitWidths: { day: 2.5 } }}
        timelineLines={{ vertical: "dashed", horizontal: true }}
        barLabel="inside"
        i18n={{ labels: { resources: "" } }}
        interactions={{ drag: false, resize: false, selectSlot: false }}
        classNames={{
          treePane: "bg-card",
          timelinePane: "bg-card",
          scrollbarRail: "bg-card",
          event: "rounded-sm border-0! bg-transparent! p-0! shadow-none!",
        }}
        renderResourceLabel={({ resource }) => {
          if (!(resource.id in MARKET_METADATA)) return null
          const id = resource.id as MarketCalendarId
          const metadata = MARKET_METADATA[id]
          return (
            <span className="flex min-w-0 flex-1 items-center gap-2 p-2">
              <span aria-hidden className="shrink-0 text-base leading-none">{flagEmoji(metadata.countryCode)}</span>
              <span className="min-w-0 truncate text-sm font-medium" title={metadata.fullName}>{metadata.shortName}</span>
              <MarketStatus calendarId={id} sessions={sessions} date={date} timeZone={timeZone} />
            </span>
          )
        }}
        renderEvent={({ occurrence }) => {
          const data = occurrence.event.data
          return (
            <div
              className={cn("h-full w-full rounded-sm", data?.kind === "regular" ? "bg-chart-2" : "bg-muted-foreground/35")}
              aria-label={data?.kind === "break" ? "Scheduled intraday break" : "Scheduled regular trading session"}
            />
          )
        }}
      >
        <GanttNav className="shrink-0">
          <GanttNavToday variant="outline" alignStart>Today</GanttNavToday>
          <GanttScaleSwitcher scales={["week", "day"]} />
          <GanttNavPrev variant="outline" />
          <GanttNavNext variant="outline" />
          <GanttTitle className="min-w-48 text-sm font-medium" />
        </GanttNav>
        <GanttView className="min-h-0 flex-1" />
      </Gantt>
      <StockScreener />
    </>
  )
}
