"use client"

import { useState, useSyncExternalStore } from "react"
import { CalendarDaysIcon, ChevronLeftIcon, ChevronRightIcon } from "lucide-react"

import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty"
import { Skeleton } from "@/components/ui/skeleton"
import { getDateTimeFormatter } from "@/lib/intl-formatters"
import type { TimelineEvent, TimelineResource, TimelineView } from "@/features/market-timeline/data"

function getEventDate(event: TimelineEvent): Date {
  return event.allDay
    ? new Date(`${event.start.slice(0, 10)}T00:00:00`)
    : new Date(event.start)
}

function localDateKey(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`
}

function getLocalWeekRange(
  todayKey: string,
  weekStartsOn: TimelineView["weekStartsOn"]
): { start: Date; end: Date } {
  const start = new Date(`${todayKey}T00:00:00`)
  const daysSinceWeekStart = (start.getDay() - weekStartsOn + 7) % 7
  start.setDate(start.getDate() - daysSinceWeekStart)
  const end = new Date(start)
  end.setDate(end.getDate() + 7)
  return { start, end }
}

function getLocalCurrentMinute(): number {
  return Math.floor(Date.now() / 60_000)
}

function getServerCurrentMinute(): number | null {
  return null
}

function subscribeToLocalMinute(onChange: () => void): () => void {
  const interval = window.setInterval(onChange, 60_000)
  document.addEventListener("visibilitychange", onChange)
  window.addEventListener("focus", onChange)
  return () => {
    window.clearInterval(interval)
    document.removeEventListener("visibilitychange", onChange)
    window.removeEventListener("focus", onChange)
  }
}

function eventOverlapsWeek(event: TimelineEvent, start: Date, end: Date): boolean {
  const eventStart = getEventDate(event)
  const eventEnd = event.allDay
    ? new Date(`${event.end.slice(0, 10)}T00:00:00`)
    : new Date(event.end)

  if (eventEnd.getTime() <= eventStart.getTime()) {
    return eventStart >= start && eventStart < end
  }
  return eventStart < end && eventEnd > start
}

function isUpcomingEvent(event: TimelineEvent, now: Date): boolean {
  const eventStart = getEventDate(event)
  if (event.allDay) {
    const todayStart = new Date(`${localDateKey(now)}T00:00:00`)
    return eventStart >= todayStart
  }
  return eventStart >= now
}

function formatEventTime(event: TimelineEvent): string {
  const date = getEventDate(event)
  const weekday = getDateTimeFormatter(undefined, { weekday: "short" }).format(date)
  if (event.allDay) return `${weekday} · All day`
  const time = getDateTimeFormatter(undefined, { hour: "numeric", minute: "2-digit" }).format(date)
  return `${weekday} · ${time}`
}

export function TimelineSummary({
  events,
  resources,
  weekStartsOn,
}: {
  events: TimelineEvent[]
  resources: TimelineResource[]
  weekStartsOn: TimelineView["weekStartsOn"]
}) {
  const [weekOffset, setWeekOffset] = useState(0)
  const currentMinute = useSyncExternalStore(
    subscribeToLocalMinute,
    getLocalCurrentMinute,
    getServerCurrentMinute
  )
  const now = currentMinute === null ? null : new Date(currentMinute * 60_000)
  const todayKey = now ? localDateKey(now) : null
  const currentWeekRange = todayKey ? getLocalWeekRange(todayKey, weekStartsOn) : null
  const weekRange = currentWeekRange ? {
    start: new Date(currentWeekRange.start),
    end: new Date(currentWeekRange.end),
  } : null
  if (weekRange) {
    weekRange.start.setDate(weekRange.start.getDate() + weekOffset * 7)
    weekRange.end.setDate(weekRange.end.getDate() + weekOffset * 7)
  }

  const upcomingWeekEvents = weekRange && now
    ? events.filter((event) =>
        eventOverlapsWeek(event, weekRange.start, weekRange.end) &&
        (weekOffset !== 0 || isUpcomingEvent(event, now))
      )
    : []
  const summaryEvents = [...upcomingWeekEvents].sort(
    (left, right) => getEventDate(left).getTime() - getEventDate(right).getTime()
  )
  const countsByResource = resources
    .map((resource) => ({
      resource,
      count: summaryEvents.filter((event) => event.resourceId === resource.id).length,
    }))
    .filter(({ count }) => count > 0)
  const weekLabel = weekRange
    ? `${getDateTimeFormatter(undefined, { month: "short", day: "numeric" }).format(weekRange.start)} – ${getDateTimeFormatter(undefined, { month: "short", day: "numeric", year: "numeric" }).format(new Date(weekRange.end.getTime() - 1))}`
    : null

  return (
    <aside aria-label="Timeline summary" aria-busy={todayKey === null} className="min-h-128 rounded-2xl bg-card p-4 shadow-(--surface-shadow)">
      <div className="flex items-center justify-between gap-3">
        <div className="flex shrink-0 items-center gap-1">
          <button type="button" onClick={() => setWeekOffset((offset) => offset - 1)} aria-label="Previous week" className="inline-flex size-8 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
            <ChevronLeftIcon className="size-4" aria-hidden="true" />
          </button>
          {weekLabel && <p className="mt-0.5 text-xs text-muted-foreground">{weekLabel}</p>}
          <button type="button" onClick={() => setWeekOffset((offset) => offset + 1)} aria-label="Next week" className="inline-flex size-8 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
            <ChevronRightIcon className="size-4" aria-hidden="true" />
          </button>
        </div>
        {todayKey === null ? <Skeleton className="h-4 w-12" aria-hidden="true" /> : (
          <span className="text-xs text-muted-foreground">
            {summaryEvents.length} {summaryEvents.length === 1 ? "event" : "events"}
          </span>
        )}
      </div>

      <section aria-label="Events by source" className="mt-4 space-y-2">
        {todayKey === null ? (
          <div className="flex items-center gap-2" aria-hidden="true">
            <Skeleton className="size-2.5 rounded-full" />
            <Skeleton className="h-4 w-32" />
            <Skeleton className="ms-auto h-3 w-5" />
          </div>
        ) : countsByResource.map(({ resource, count }) => (
          <div key={resource.id} className="flex items-center gap-2 text-sm">
            <span aria-hidden="true" className="size-2.5 shrink-0 rounded-full" style={{ backgroundColor: resource.color }} />
            <span className="min-w-0 flex-1 truncate">{resource.title}</span>
            <span className="num text-xs text-muted-foreground">{count}</span>
          </div>
        ))}
      </section>

      <section aria-label="Timeline events" className="mt-4 border-t pt-3">
        {todayKey === null ? (
          <div className="space-y-3 py-2" role="status">
            <span className="sr-only">Loading events for the selected week</span>
            <div aria-hidden="true">
              {Array.from({ length: 2 }, (_, index) => (
                <div key={index} className="flex items-start gap-2 px-2 py-2">
                  <Skeleton className="mt-1 size-2 shrink-0 rounded-full" />
                  <div className="min-w-0 flex-1 space-y-2">
                    <Skeleton className="h-4 w-4/5" />
                    <Skeleton className="h-3 w-1/3" />
                  </div>
                </div>
              ))}
            </div>
          </div>
        ) : summaryEvents.length ? (
          <ul className="panel-scroll-area max-h-128 space-y-1 overflow-y-auto">
            {summaryEvents.map((event) => (
              <li key={event.id} className="flex min-w-0 gap-2 rounded-lg px-2 py-2 hover:bg-muted/50">
                <span aria-hidden="true" className="mt-1.5 size-2 shrink-0 rounded-full" style={{ backgroundColor: event.color }} />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium" title={event.title}>{event.title}</p>
                  <p className="truncate text-xs text-muted-foreground">{formatEventTime(event)}</p>
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <Empty className="border border-dashed py-6">
            <EmptyHeader>
              <EmptyMedia variant="icon"><CalendarDaysIcon /></EmptyMedia>
              <EmptyTitle>{weekOffset === 0 ? "No upcoming events this week" : "No events this week"}</EmptyTitle>
              <EmptyDescription>{weekOffset === 0 ? "The next event for this week will appear here." : "There are no events in the selected week."}</EmptyDescription>
            </EmptyHeader>
          </Empty>
        )}
      </section>
    </aside>
  )
}
