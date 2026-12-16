"use client"

import { useSyncExternalStore } from "react"
import { CalendarDaysIcon } from "lucide-react"

import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty"
import type { TimelineEvent, TimelineResource } from "@/features/market-timeline/data"

function getEventDate(event: TimelineEvent): Date {
  return event.allDay
    ? new Date(`${event.start.slice(0, 10)}T00:00:00`)
    : new Date(event.start)
}

function localDateKey(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`
}

function getLocalTodayKey(): string | null {
  return localDateKey(new Date())
}

function getServerTodayKey(): string | null {
  return null
}

function subscribeToLocalDay(onChange: () => void): () => void {
  let lastKey = localDateKey(new Date())
  const checkForDayChange = () => {
    const nextKey = localDateKey(new Date())
    if (nextKey === lastKey) return
    lastKey = nextKey
    onChange()
  }

  const interval = window.setInterval(checkForDayChange, 60_000)
  document.addEventListener("visibilitychange", checkForDayChange)
  window.addEventListener("focus", checkForDayChange)
  return () => {
    window.clearInterval(interval)
    document.removeEventListener("visibilitychange", checkForDayChange)
    window.removeEventListener("focus", checkForDayChange)
  }
}

function getEventDateKey(event: TimelineEvent): string {
  return event.allDay ? event.start.slice(0, 10) : localDateKey(getEventDate(event))
}

function formatEventTime(event: TimelineEvent): string {
  if (event.allDay) return "All day"
  const date = getEventDate(event)
  return new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" }).format(date)
}

export function TimelineSummary({
  events,
  resources,
}: {
  events: TimelineEvent[]
  resources: TimelineResource[]
}) {
  const todayKey = useSyncExternalStore(
    subscribeToLocalDay,
    getLocalTodayKey,
    getServerTodayKey
  )

  const todayEvents = todayKey
    ? events.filter((event) => getEventDateKey(event) === todayKey)
    : []
  const countsByResource = resources
    .map((resource) => ({
      resource,
      count: todayEvents.filter((event) => event.resourceId === resource.id).length,
    }))
    .filter(({ count }) => count > 0)
  const sortedEvents = [...todayEvents].sort(
    (left, right) => getEventDate(left).getTime() - getEventDate(right).getTime()
  )

  return (
    <aside aria-label="Timeline summary" className="rounded-2xl bg-card p-4 shadow-(--surface-shadow)">
      <div className="flex items-center justify-between gap-3">
        <h2 className="font-heading text-base font-semibold tracking-tight">Today</h2>
        <span className="text-xs text-muted-foreground">{todayKey ? `${todayEvents.length} events` : "—"}</span>
      </div>

      <section aria-label="Events by source" className="mt-4 space-y-2">
        {countsByResource.map(({ resource, count }) => (
          <div key={resource.id} className="flex items-center gap-2 text-sm">
            <span aria-hidden="true" className="size-2.5 shrink-0 rounded-full" style={{ backgroundColor: resource.color }} />
            <span className="min-w-0 flex-1 truncate">{resource.title}</span>
            <span className="num text-xs text-muted-foreground">{count}</span>
          </div>
        ))}
      </section>

      <section aria-label="Timeline events" className="mt-4 border-t pt-3">
        <h3 className="mb-2 text-xs font-medium text-muted-foreground">Events today</h3>
        {todayKey === null ? (
          <p role="status" className="py-4 text-center text-sm text-muted-foreground">Loading today’s events…</p>
        ) : sortedEvents.length ? (
          <ul className="news-feed-panel-scroll max-h-128 space-y-1 overflow-y-auto">
            {sortedEvents.map((event) => (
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
              <EmptyTitle>No events today</EmptyTitle>
              <EmptyDescription>Timeline events for today will appear here.</EmptyDescription>
            </EmptyHeader>
          </Empty>
        )}
      </section>
    </aside>
  )
}
