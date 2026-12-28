"use client"

import { ArrowLeftIcon, ArrowRightIcon, CalendarDaysIcon } from "lucide-react"
import { useEffect, useMemo, useState, useSyncExternalStore } from "react"

import { Button } from "@/components/ui/button"
import { Calendar } from "@/components/ui/calendar"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { cn } from "@/lib/utils"
import { getDateTimeFormatter } from "@/lib/intl-formatters"

import { MARKET_METADATA, MARKET_REGIONS, type MarketCalendarId, type MarketRegion } from "./metadata"
import { dateInTimeZone, formatClock, formatDay, localDayWindow, scheduledStatus, sessionsForLocalDay, shiftLocalDate, type MarketCalendarData, type VisibleSession } from "./time"

let clockSnapshot = 0
const clockListeners = new Set<() => void>()
let clockTimer: ReturnType<typeof setInterval> | undefined

function dateFromCalendarKey(value: string): Date {
  const [year, month, day] = value.split("-").map(Number)
  return new Date(year, month - 1, day)
}

function calendarKeyFromDate(value: Date): string {
  return `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, "0")}-${String(value.getDate()).padStart(2, "0")}`
}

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
  const formatter = getDateTimeFormatter("en-US", { timeZone, month: "short", day: "numeric", hour: "2-digit", minute: "2-digit", timeZoneName: "short" })
  const open = formatter.format(session.open)
  const close = formatter.format(session.close)
  return `${metadata.fullName} · scheduled regular session\n${open} – ${close}${session.sourceDate !== dateInTimeZone(session.open, metadata.timeZone) ? `\nExchange session date: ${session.sourceDate}` : ""}`
}

function MarketStatus({ calendarId, sessions, date, timeZone }: { calendarId: MarketCalendarId; sessions: VisibleSession[]; date: string; timeZone: string }) {
  const now = useMinuteClock()
  const metadata = MARKET_METADATA[calendarId]
  const currentSessions = sessions.filter((session) => session.calendarId === calendarId)
  const today = !!now && dateForZone(now, timeZone) === date
  const status = scheduledStatus(currentSessions, now, timeZone)
  const label = today ? status.label : currentSessions.length > 0 ? "Scheduled" : "Closed"
  const sessionRanges = [...new Set(currentSessions.map((session) => `${formatClock(session.open, timeZone)} – ${formatClock(session.close, timeZone)}`))]
  const detail = today
    ? status.nextChangeAt ? `${status.detail} · ${relativeTime(status.nextChangeAt, now)}` : status.detail
    : sessionRanges.length > 0 ? sessionRanges.join(" · ") : "No scheduled session"
  const compactDetail = currentSessions.length === 0 ? "Closed" : detail.replace(/^(Opens|Closes|Resumes)\s+/, "")
  const state = today ? status.state : currentSessions.length > 0 ? "upcoming" : "closed"
  return (
    <span className="ms-auto hidden min-w-0 items-center gap-2 text-right md:flex" title={`${metadata.fullName}: ${label}. ${detail}`}>
      <i aria-hidden className={cn("size-2 shrink-0 rounded-full", state === "open" ? "bg-success" : state === "upcoming" ? "bg-warning" : "bg-muted-foreground/60")} />
      <span className="min-w-0">
        <span className="block truncate text-xs text-muted-foreground">{compactDetail}</span>
        <span className="sr-only">Scheduled status only, not live exchange status.</span>
      </span>
    </span>
  )
}

function SessionRow({
  calendarId,
  sessions,
  date,
  timeZone,
  window,
}: {
  calendarId: MarketCalendarId
  sessions: VisibleSession[]
  date: string
  timeZone: string
  window: ReturnType<typeof localDayWindow>
}) {
  const metadata = MARKET_METADATA[calendarId]
  const currentSessions = sessions.filter((session) => session.calendarId === calendarId)

  return (
    <div className="grid min-h-14 grid-cols-[96px_minmax(0,1fr)] items-center border-b last:border-b-0 sm:grid-cols-[190px_minmax(0,1fr)] lg:min-h-10 lg:grid-cols-[250px_minmax(0,1fr)]">
      <div className="sticky left-0 z-10 flex min-w-0 items-center gap-2 bg-card pe-2 sm:gap-3">
        <span aria-hidden className="text-base leading-none">{flagEmoji(metadata.countryCode)}</span>
        <span className="truncate text-sm font-medium" title={metadata.fullName}>{metadata.shortName}</span>
        <MarketStatus calendarId={calendarId} sessions={sessions} date={date} timeZone={timeZone} />
      </div>
      <div className="relative h-9 rounded-md bg-transparent lg:h-7">
        {currentSessions.flatMap((session, sessionIndex) => session.segments.map((segment, segmentIndex) => {
          const left = ((segment.start - window.start) / window.duration) * 100
          const width = ((segment.end - segment.start) / window.duration) * 100
          return (
            <div
              key={`${session.sourceDate}-${sessionIndex}-${segmentIndex}`}
              className={cn("absolute inset-y-0.5 min-w-px rounded-sm", segment.kind === "regular" ? "bg-chart-2" : "bg-muted-foreground/30")}
              style={{ left: `${left}%`, width: `${width}%` }}
              title={segment.kind === "break"
                ? `${metadata.fullName} · intraday break\n${formatClock(segment.start, timeZone, true)} – ${formatClock(segment.end, timeZone, true)}`
                : sessionTitle(session, timeZone)}
              aria-label={segment.kind === "break" ? "Scheduled intraday break" : "Scheduled regular trading session"}
            />
          )
        }))}
      </div>
    </div>
  )
}

function CurrentTimeMarker({ date, timeZone, window, rowCount }: { date: string; timeZone: string; window: ReturnType<typeof localDayWindow>; rowCount: number }) {
  const now = useMinuteClock()
  if (!now || dateForZone(now, timeZone) !== date || now < window.start || now >= window.end) return null
  const left = ((now - window.start) / window.duration) * 100
  const time = formatClock(now, timeZone)
  const clampedLeft = Math.min(95, Math.max(5, left))

  return (
    <div className="pointer-events-none absolute inset-y-0 inset-e-0 inset-s-24 z-20 h-(--market-marker-height) sm:inset-s-47.5 lg:inset-s-62.5 lg:h-(--market-marker-height-compact)" style={{ "--market-marker-height": `${rowCount * 3.5 + 2.5}rem`, "--market-marker-height-compact": `${rowCount * 2.5 + 2.5}rem` } as React.CSSProperties} aria-hidden>
      <span className="absolute top-0 bottom-6 w-0.5 -translate-x-1/2 bg-primary" style={{ left: `${left}%` }} />
      <span className="absolute bottom-0 -translate-x-1/2 rounded-md bg-primary px-2.5 py-1 font-mono text-xs font-semibold tabular-nums text-primary-foreground shadow-sm" style={{ left: `${clampedLeft}%` }}>{time}</span>
    </div>
  )
}

export function MarketSessions() {
  const [mounted, setMounted] = useState(false)
  const [localTimeZone, setLocalTimeZone] = useState("")
  const [date, setDate] = useState("")
  const [calendarOpen, setCalendarOpen] = useState(false)
  const [region, setRegion] = useState<MarketRegion | "All regions">("All regions")
  const [calendars, setCalendars] = useState<MarketCalendarData | null>(null)
  const timeZone = localTimeZone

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
      const detected = Intl.DateTimeFormat().resolvedOptions().timeZone
      const safeZone = detected || "UTC"
      setLocalTimeZone(safeZone)
      setDate(dateForZone(Date.now(), safeZone))
      setMounted(true)
    }, 0)

    return () => window.clearTimeout(timeout)
  }, [])

  const sessions = useMemo(() => mounted && date && timeZone && calendars ? sessionsForLocalDay(date, timeZone, calendars) : [], [calendars, date, mounted, timeZone])
  const dayWindow = useMemo(() => mounted && date && timeZone ? localDayWindow(date, timeZone) : null, [date, mounted, timeZone])
  const ids = useMemo(() => (Object.keys(MARKET_METADATA) as MarketCalendarId[]).filter((id) => region === "All regions" || MARKET_METADATA[id].region === region), [region])
  const hours = dayWindow ? Math.round(dayWindow.duration / 3_600_000) : 24
  const ticks = Array.from({ length: hours }, (_, index) => index)
  const coverage = useMemo(() => {
    const all = Object.values(calendars ?? {}).flatMap((calendar) => calendar.sessions.map((session) => session.date)).sort()
    return all.length ? `${all[0]} – ${all[all.length - 1]}` : ""
  }, [calendars])

  const changeDay = (offset: number) => setDate((current) => current ? shiftLocalDate(current, offset) : current)
  const goNow = () => localTimeZone && setDate(dateForZone(Date.now(), localTimeZone))

  if (!mounted || !date || !timeZone || !dayWindow || !calendars) {
    return <section className="h-64 animate-pulse rounded-xl bg-muted" aria-label="Loading market sessions" />
  }

  return (
    <div className="space-y-4">
      <section className="overflow-hidden rounded-xl bg-card shadow-(--surface-shadow)" aria-label="Market sessions timeline">
        <div className="flex flex-wrap items-center gap-2 border-b px-3 py-3 sm:px-4">
          <Button variant="outline" size="icon-sm" aria-label="Previous day" onClick={() => changeDay(-1)}><ArrowLeftIcon /></Button>
          <time className="min-w-48 text-sm font-medium" dateTime={date}>{formatDay(date, timeZone)}</time>
          <Button variant="outline" size="icon-sm" aria-label="Next day" onClick={() => changeDay(1)}><ArrowRightIcon /></Button>
          <Popover open={calendarOpen} onOpenChange={setCalendarOpen}>
            <PopoverTrigger render={<Button type="button" variant="outline" size="icon-sm" aria-label={`Select date, ${formatDay(date, timeZone)}`} title="Select date"><CalendarDaysIcon /></Button>} />
            <PopoverContent align="start" className="w-auto p-0">
              <Calendar
                mode="single"
                selected={dateFromCalendarKey(date)}
                onSelect={(selectedDate) => {
                  if (selectedDate) {
                    setDate(calendarKeyFromDate(selectedDate))
                    setCalendarOpen(false)
                  }
                }}
              />
            </PopoverContent>
          </Popover>
          <Button variant="outline" size="sm" onClick={goNow}>Now</Button>
          <label className="ms-auto flex items-center gap-2 text-xs text-muted-foreground">
            <span>Region</span>
            <Select value={region} onValueChange={(value) => { if (value) setRegion(value as MarketRegion | "All regions") }}>
              <SelectTrigger className="h-8 max-w-44" aria-label="Filter by region"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="All regions">All regions</SelectItem>
                {MARKET_REGIONS.map((value) => <SelectItem key={value} value={value}>{value}</SelectItem>)}
              </SelectContent>
            </Select>
          </label>
        </div>

        <div className="w-full overflow-x-clip">
          <div className="w-full px-3 pb-3 sm:px-4">
            <div className="grid grid-cols-[96px_minmax(0,1fr)] border-b sm:grid-cols-[190px_minmax(0,1fr)] lg:grid-cols-[250px_minmax(0,1fr)]">
              <div className="sticky left-0 z-10 bg-card" />
              <div className="grid h-10 min-w-0 text-xs text-muted-foreground" style={{ gridTemplateColumns: `repeat(${hours}, minmax(0, 1fr))` }}>
                {ticks.map((hour) => (
                  <span key={hour} className="relative -translate-x-1/2 pt-2 tabular-nums" style={{ gridColumn: hour + 1 }}>
                    {hour % 4 === 0 && formatClock(dayWindow.start + hour * 3_600_000, timeZone)}
                  </span>
                ))}
              </div>
            </div>
            <div className="relative">
              <div className="pointer-events-none absolute inset-y-0 inset-e-0 inset-s-24 grid sm:inset-s-47.5 lg:inset-s-62.5" style={{ gridTemplateColumns: `repeat(${hours}, minmax(0, 1fr))` }} aria-hidden>
                {ticks.map((hour) => <span key={hour} className="border-s border-dashed border-border/80" />)}
              </div>
              <div className="relative z-10">
                {ids.map((id) => (
                  <SessionRow key={id} calendarId={id} sessions={sessions} date={date} timeZone={timeZone} window={dayWindow} />
                ))}
              </div>
              <CurrentTimeMarker date={date} timeZone={timeZone} window={dayWindow} rowCount={ids.length} />
            </div>
          </div>
        </div>

        <footer className="flex flex-wrap items-center justify-between gap-3 border-t px-3 py-3 text-xs text-muted-foreground sm:px-4">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2" aria-label="Timeline legend">
            <span className="inline-flex items-center gap-1.5"><i className="size-2 rounded-full bg-chart-2" />Regular session</span>
            <span className="inline-flex items-center gap-1.5"><i className="size-2 rounded-full bg-muted-foreground/40" />Intraday break</span>
            <span className="inline-flex items-center gap-1.5"><i className="h-3 w-0.5 bg-primary" />Current time</span>
          </div>
          <span>Calendar schedule · not live exchange data · coverage {coverage}</span>
        </footer>
      </section>
    </div>
  )
}
