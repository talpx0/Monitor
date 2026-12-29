import { TZDate } from "@date-fns/tz"

import { getDateTimeFormatter } from "@/lib/intl-formatters"

import { MARKET_METADATA, type MarketCalendarId } from "./metadata"

type SourceSession = {
  date: string
  market_open: string
  market_close: string
  break_start?: string
  break_end?: string
}
export type MarketCalendarData = Record<MarketCalendarId, { timezone: string; sessions: SourceSession[] }>

export type SessionSegment = { kind: "regular" | "break"; start: number; end: number }
export type VisibleSession = {
  calendarId: MarketCalendarId
  sourceDate: string
  open: number
  close: number
  segments: SessionSegment[]
}

export type LocalDayWindow = { start: number; end: number; duration: number }

export function dateInTimeZone(instant: number | Date, timeZone: string): string {
  const parts = getDateTimeFormatter("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(instant)
  const values = Object.fromEntries(parts.map(({ type, value }) => [type, value]))
  return `${values.year}-${values.month}-${values.day}`
}

export function localDayWindow(date: string, timeZone: string): LocalDayWindow {
  const [year, month, day] = date.split("-").map(Number)
  const start = TZDate.tz(timeZone, year, month - 1, day).getTime()
  const end = TZDate.tz(timeZone, year, month - 1, day + 1).getTime()
  return { start, end, duration: end - start }
}

export function formatClock(instant: number, timeZone: string, withZone = false): string {
  return getDateTimeFormatter("en-GB", {
    timeZone,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
    ...(withZone ? { timeZoneName: "short" as const } : {}),
  }).format(instant)
}

export function formatDay(date: string, timeZone: string): string {
  const [year, month, day] = date.split("-").map(Number)
  const instant = TZDate.tz(timeZone, year, month - 1, day, 12).getTime()
  return getDateTimeFormatter("en-US", {
    timeZone,
    weekday: "long",
    month: "long",
    day: "numeric",
    year: "numeric",
  }).format(instant)
}

export function shiftLocalDate(date: string, offset: number): string {
  const [year, month, day] = date.split("-").map(Number)
  const shifted = new Date(Date.UTC(year, month - 1, day + offset))
  return [shifted.getUTCFullYear(), String(shifted.getUTCMonth() + 1).padStart(2, "0"), String(shifted.getUTCDate()).padStart(2, "0")].join("-")
}

function segmentsFor(session: SourceSession, start: number, end: number): SessionSegment[] {
  const open = Math.max(Date.parse(session.market_open), start)
  const close = Math.min(Date.parse(session.market_close), end)
  if (close <= open) return []

  const breakStart = session.break_start ? Date.parse(session.break_start) : null
  const breakEnd = session.break_end ? Date.parse(session.break_end) : null
  if (breakStart === null || breakEnd === null || breakEnd <= open || breakStart >= close) return [{ kind: "regular", start: open, end: close }]

  const segments: SessionSegment[] = []
  const clippedBreakStart = Math.max(open, breakStart)
  const clippedBreakEnd = Math.min(close, breakEnd)
  if (clippedBreakStart > open) segments.push({ kind: "regular", start: open, end: clippedBreakStart })
  segments.push({ kind: "break", start: clippedBreakStart, end: clippedBreakEnd })
  if (clippedBreakEnd < close) segments.push({ kind: "regular", start: clippedBreakEnd, end: close })
  return segments
}

/** Selects sessions by UTC overlap with the requested local civil day. This
 * naturally brings in previous/next exchange dates and handles overnight rows. */
export function sessionsForLocalDay(date: string, timeZone: string, calendars: MarketCalendarData): VisibleSession[] {
  const window = localDayWindow(date, timeZone)
  const result: VisibleSession[] = []

  for (const [calendarId, calendar] of Object.entries(calendars) as [MarketCalendarId, MarketCalendarData[MarketCalendarId]][]) {
    for (const session of calendar.sessions) {
      const open = Date.parse(session.market_open)
      const close = Date.parse(session.market_close)
      if (open >= window.end || close <= window.start) continue
      result.push({
        calendarId,
        sourceDate: session.date,
        open,
        close,
        // Keep the full source session. ReUI clips it to the visible timeline,
        // so overnight sessions can continue naturally past midnight.
        segments: segmentsFor(session, open, close),
      })
    }
  }

  return result.sort((a, b) => {
    const nameOrder = MARKET_METADATA[a.calendarId].shortName.localeCompare(MARKET_METADATA[b.calendarId].shortName)
    return nameOrder || a.open - b.open
  })
}

export type ScheduledStatus = { label: string; detail: string; state: "open" | "break" | "upcoming" | "closed"; nextChangeAt: number | null }

function formatTransitionTime(instant: number, now: number, timeZone: string): string {
  const currentDate = dateInTimeZone(now, timeZone)
  const transitionDate = dateInTimeZone(instant, timeZone)
  if (transitionDate === shiftLocalDate(currentDate, 1)) return `tmr ${formatClock(instant, timeZone)}`
  if (transitionDate !== currentDate) {
    const weekday = getDateTimeFormatter("en-US", { timeZone, weekday: "short" }).format(instant)
    return `${weekday} ${formatClock(instant, timeZone)}`
  }
  return formatClock(instant, timeZone)
}

export function scheduledStatus(sessions: VisibleSession[], now: number, timeZone: string): ScheduledStatus {
  const allSegments = sessions.flatMap((session) => session.segments).sort((a, b) => a.start - b.start)
  const current = allSegments.find((segment) => now >= segment.start && now < segment.end)
  if (current?.kind === "regular") {
    return { label: "Open", detail: `Closes ${formatTransitionTime(current.end, now, timeZone)}`, state: "open", nextChangeAt: current.end }
  }
  if (current?.kind === "break") {
    return { label: "Break", detail: `Resumes ${formatTransitionTime(current.end, now, timeZone)}`, state: "break", nextChangeAt: current.end }
  }

  const nextOpen = allSegments.find((segment) => segment.kind === "regular" && segment.start > now)
  if (nextOpen) {
    return { label: "Upcoming", detail: `Opens ${formatTransitionTime(nextOpen.start, now, timeZone)}`, state: "upcoming", nextChangeAt: nextOpen.start }
  }
  return { label: "Closed", detail: "No scheduled session", state: "closed", nextChangeAt: null }
}
