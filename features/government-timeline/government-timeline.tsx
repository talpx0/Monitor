"use client"

import { useCallback, useEffect, useMemo, useState } from "react"
import { ArrowDownWideNarrowIcon, ArrowUpWideNarrowIcon, CalendarDaysIcon, ExternalLinkIcon, RefreshCwIcon } from "lucide-react"
import type { DateRange } from "react-day-picker"

import { Gantt } from "@/components/reui/gantt/gantt"
import type { GanttEvent, GanttResource } from "@/components/reui/gantt/gantt-types"
import { GanttNav } from "@/components/reui/gantt/gantt-nav"
import { GanttView } from "@/components/reui/gantt/gantt-view"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Calendar } from "@/components/ui/calendar"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { getDateTimeFormatter } from "@/lib/intl-formatters"
import type { GovernmentAnnouncement } from "@/features/government-timeline/government-timeline-data"

interface DodSource {
  label: string
  url: string
  type: string
  format?: string
  coverage?: string
}

interface DodItem {
  id: string
  label: string
  methods: string[]
  sources: DodSource[]
}

interface DodGroup {
  id: string
  label: string
  items: DodItem[]
}

const GROUP_COLORS = ["#60a5fa", "#34d399", "#fbbf24", "#fb7185", "#a78bfa", "#22d3ee", "#f97316"]
const WEEK_STARTS_ON = 0 as const

function dateInNewYork(value: string): string {
  const parts = getDateTimeFormatter("en-CA", {
    timeZone: "America/New_York",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date(value))
  const part = (type: string) => parts.find((item) => item.type === type)?.value ?? ""
  return `${part("year")}-${part("month")}-${part("day")}`
}

function todayInNewYork(): string {
  return dateInNewYork(new Date().toISOString())
}

function dateFromCalendarKey(value: string): Date {
  const [year, month, day] = value.split("-").map(Number)
  return new Date(year, month - 1, day)
}

function calendarKeyFromDate(value: Date): string {
  const year = value.getFullYear()
  const month = String(value.getMonth() + 1).padStart(2, "0")
  const day = String(value.getDate()).padStart(2, "0")
  return `${year}-${month}-${day}`
}

function formatCalendarDate(value: Date): string {
  return new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric" }).format(value)
}

function nextDate(value: string): string {
  const date = new Date(`${value}T00:00:00.000Z`)
  date.setUTCDate(date.getUTCDate() + 1)
  return date.toISOString().slice(0, 10)
}

function formatDate(value: string): string {
  return getDateTimeFormatter("en-US", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "America/New_York",
  }).format(new Date(value))
}

interface AnnouncementEventData {
  url: string
  summary: string
  sourceLabel: string
}

export function GovernmentTimeline({
  pageSlug,
  groups,
}: {
  pageSlug: string
  groups: DodGroup[]
}) {
  const [isRefreshing, setIsRefreshing] = useState(false)
  const [announcements, setAnnouncements] = useState<GovernmentAnnouncement[]>([])
  const [loadingAnnouncements, setLoadingAnnouncements] = useState(true)
  const [announcementError, setAnnouncementError] = useState(false)
  const [selectedGroupId, setSelectedGroupId] = useState("all")
  const [sortOrder, setSortOrder] = useState<"newest" | "oldest">("newest")
  const [calendarOpen, setCalendarOpen] = useState(false)
  const [dateRange, setDateRange] = useState<DateRange>(() => {
    const today = dateFromCalendarKey(todayInNewYork())
    const monthStart = new Date(today.getFullYear(), today.getMonth(), 1)
    return { from: monthStart, to: today }
  })
  const loadAnnouncements = useCallback(async (signal?: AbortSignal) => {
    setLoadingAnnouncements(true)
    setAnnouncementError(false)
    try {
      const response = await fetch(`/api/${pageSlug}`, { cache: "no-store", signal })
      if (!response.ok) throw new Error("Government announcements could not be loaded.")
      const payload = await response.json() as { announcements?: GovernmentAnnouncement[] }
      if (!Array.isArray(payload.announcements)) throw new Error("Government announcements response was invalid.")
      setAnnouncements(payload.announcements)
    } catch {
      if (!signal?.aborted) setAnnouncementError(true)
    } finally {
      if (!signal?.aborted) setLoadingAnnouncements(false)
    }
  }, [pageSlug])

  useEffect(() => {
    const controller = new AbortController()
    void loadAnnouncements(controller.signal)
    return () => controller.abort()
  }, [loadAnnouncements])
  const refreshAnnouncements = useCallback(async () => {
    setIsRefreshing(true)
    try {
      await loadAnnouncements()
    } finally {
      setIsRefreshing(false)
    }
  }, [loadAnnouncements])
  // The group selector below filters only the news feed; keep the Gantt's
  // resource tree and event set stable when the feed filter changes.
  const visibleGroups = groups
  const rangeStart = dateRange.from ? calendarKeyFromDate(dateRange.from) : undefined
  const rangeEnd = dateRange.to ? calendarKeyFromDate(dateRange.to) : rangeStart
  const rangeAnnouncements = announcements.filter((announcement) => {
    const day = dateInNewYork(announcement.date)
    return (!rangeStart || day >= rangeStart) && (!rangeEnd || day <= rangeEnd)
  })
  const visibleAnnouncements = selectedGroupId === "all"
    ? rangeAnnouncements
    : rangeAnnouncements.filter((announcement) => announcement.groupId === selectedGroupId)
  const sortedAnnouncements = [...visibleAnnouncements].sort((left, right) =>
    sortOrder === "newest"
      ? right.date.localeCompare(left.date)
      : left.date.localeCompare(right.date)
  )
  const rangeLabel = rangeStart && rangeEnd
    ? rangeStart === rangeEnd
      ? rangeStart === todayInNewYork() ? "Today" : formatCalendarDate(dateFromCalendarKey(rangeStart))
      : `${formatCalendarDate(dateFromCalendarKey(rangeStart))} – ${formatCalendarDate(dateFromCalendarKey(rangeEnd))}`
    : "Choose date range"
  const items = visibleGroups.flatMap((group) => group.items)

  const resources = useMemo<GanttResource[]>(() => groups.flatMap((group, groupIndex) =>
    group.items.map((item) => ({
      id: item.id,
      title: item.label,
      color: GROUP_COLORS[groupIndex % GROUP_COLORS.length],
    }))
  ), [groups])

  const events: GanttEvent<AnnouncementEventData>[] = announcements.map((announcement) => {
    const start = dateInNewYork(announcement.date)
    return {
      id: announcement.id,
      title: announcement.title,
      start: new Date(`${start}T00:00:00`),
      end: new Date(`${nextDate(start)}T00:00:00`),
      allDay: true,
      resourceId: announcement.sourceId,
      color: GROUP_COLORS[visibleGroups.findIndex((group) => group.id === announcement.groupId) % GROUP_COLORS.length],
      readOnly: true,
      data: {
        url: announcement.url,
        summary: announcement.summary,
        sourceLabel: announcement.sourceLabel,
      },
    }
  })

  const itemsById = new Map(items.map((item) => [item.id, item]))
  const itemCounts = new Map<string, number>()
  for (const event of announcements) itemCounts.set(event.sourceId, (itemCounts.get(event.sourceId) ?? 0) + 1)

  return (
    <div className="flex flex-col gap-4">
      <div className="min-w-0">
        <Gantt
          aria-label="Government announcements timeline"
          className="w-full overflow-hidden rounded-3xl border bg-background text-sm"
          autoHeight
          resources={resources}
          events={events}
          defaultScale="week"
          defaultZoom={1}
          weekStartsOn={WEEK_STARTS_ON}
          nowIndicator
          offDays
          offscreenIndicators
          zoomControl
          scrollbars="custom"
          rowCheckboxes={false}
          treePanel={{ width: 280, minWidth: 250, maxWidth: 460, resizable: true, nameColumnWidth: 240 }}
          metrics={{ laneHeight: 1.5, minRowHeight: 3, rowPadding: 0.5, unitWidths: { month: 4 } }}
          classNames={{
            event: "rounded-xs bg-(--gantt-event-color)/85 hover:bg-(--gantt-event-color)/95 data-selected:bg-(--gantt-event-color)/95 data-[milestone]:bg-transparent data-[milestone]:hover:bg-transparent data-[milestone]:data-selected:bg-transparent",
          }}
          interactions={{ drag: false, resize: false, selectSlot: false }}
          onEventClick={(occurrence) => window.open(occurrence.event.data?.url, "_blank", "noopener,noreferrer")}
        >
          <div className="relative">
            <GanttNav className="pe-12" />
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              aria-label="Refresh government announcements"
              title="Refresh government announcements"
              disabled={isRefreshing}
              className="absolute inset-e-3 top-1/2 z-40 -translate-y-1/2 text-muted-foreground"
              onClick={() => { void refreshAnnouncements() }}
            >
              <RefreshCwIcon className={isRefreshing ? "animate-spin" : undefined} />
            </Button>
          </div>
          <GanttView />
        </Gantt>
      </div>

      <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_340px]">
        <Card className="h-auto min-h-160 min-w-0 gap-0 p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b pb-3">
            {groups.length > 1 && (
              <label className="flex items-center gap-2 text-sm text-muted-foreground">
                <span>Group</span>
                <Select value={selectedGroupId} onValueChange={(value) => { if (value) setSelectedGroupId(value) }}>
                  <SelectTrigger className="h-8 min-w-56 max-w-[calc(100vw-8rem)]" aria-label="Filter announcements by government group">
                    <SelectValue>
                      {selectedGroupId === "all"
                        ? "All groups"
                        : groups.find((group) => group.id === selectedGroupId)?.label ?? "All groups"}
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent alignItemWithTrigger={false} className="w-max min-w-56 max-w-[calc(100vw-2rem)]">
                    <SelectItem value="all">All groups</SelectItem>
                    {groups.map((group) => <SelectItem key={group.id} value={group.id}>{group.label}</SelectItem>)}
                  </SelectContent>
                </Select>
              </label>
            )}
            <div className="ms-auto flex flex-wrap items-center justify-end gap-2 text-xs text-muted-foreground">
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-label={`Sort ${sortOrder === "newest" ? "oldest" : "newest"} first`}
                title={`Sort ${sortOrder === "newest" ? "oldest" : "newest"} first`}
                aria-pressed={sortOrder === "oldest"}
                onClick={() => setSortOrder((current) => current === "newest" ? "oldest" : "newest")}
              >
                {sortOrder === "newest" ? <ArrowDownWideNarrowIcon /> : <ArrowUpWideNarrowIcon />}
              </Button>
              <Popover open={calendarOpen} onOpenChange={setCalendarOpen}>
                <PopoverTrigger render={
                  <Button type="button" variant="outline" size="sm" aria-label={`Choose announcement date range, ${rangeLabel}`} className="h-8 gap-2 px-2 text-xs font-normal text-muted-foreground" />
                }>
                  <CalendarDaysIcon className="size-3.5" />
                  <span>{rangeLabel} · {visibleAnnouncements.length} {visibleAnnouncements.length === 1 ? "item" : "items"}</span>
                </PopoverTrigger>
                <PopoverContent align="end" className="w-auto p-2.5">
                  <Calendar
                    mode="range"
                    numberOfMonths={1}
                    selected={dateRange}
                    defaultMonth={dateRange.from}
                    onSelect={(nextRange) => {
                      if (!nextRange) return
                      setDateRange(nextRange)
                      if (nextRange.from && nextRange.to) setCalendarOpen(false)
                    }}
                  />
                </PopoverContent>
              </Popover>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-label="Refresh today's government announcements"
                title="Refresh today's announcements"
                disabled={isRefreshing}
                onClick={() => { void refreshAnnouncements() }}
              >
                <RefreshCwIcon className={isRefreshing ? "animate-spin" : undefined} />
              </Button>
            </div>
          </div>
          <div className="min-h-0 pt-2">
            {loadingAnnouncements && visibleAnnouncements.length === 0 ? (
              <div className="space-y-3 px-2 py-4" role="status" aria-label="Loading government announcements">
                {Array.from({ length: 4 }, (_, index) => (
                  <div key={index} className="space-y-2 border-b pb-4">
                    <div className="h-3 w-40 animate-pulse rounded bg-muted" />
                    <div className="h-4 w-3/4 rounded bg-muted" />
                    <div className="h-3 w-28 animate-pulse rounded bg-muted" />
                  </div>
                ))}
              </div>
            ) : announcementError && visibleAnnouncements.length === 0 ? (
              <div className="px-4 py-12 text-center text-sm text-muted-foreground">
                Government announcements could not be loaded. Use refresh to try again.
              </div>
            ) : visibleAnnouncements.length === 0 ? (
              <div className="px-4 py-12 text-center text-sm text-muted-foreground">No government announcements for this date range in this group.</div>
            ) : (
              <ul className="panel-scroll-area max-h-160 divide-y divide-border overflow-y-auto">
                {sortedAnnouncements.map((announcement) => (
                  <li key={announcement.id} className="flex min-w-0 flex-col gap-2 px-2 py-3 sm:flex-row sm:items-start sm:justify-between sm:gap-6">
                    <div className="min-w-0 flex-1">
                      <div className="mb-1 flex flex-wrap items-center gap-2">
                        <span className="text-xs font-medium text-muted-foreground">{itemsById.get(announcement.sourceId)?.label ?? announcement.sourceLabel} · {announcement.groupLabel}</span>
                      </div>
                      <h2 className="font-medium leading-snug">{announcement.title}</h2>
                      {announcement.summary && <p className="mt-1 line-clamp-3 text-sm text-muted-foreground">{announcement.summary}</p>}
                    </div>
                    <div className="flex shrink-0 items-center justify-between gap-4 sm:flex-col sm:items-end sm:gap-2">
                      <time className="text-xs tabular-nums text-muted-foreground" dateTime={announcement.date}>{formatDate(announcement.date)} ET</time>
                      <a className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline" href={announcement.url} target="_blank" rel="noreferrer">
                        Official source <ExternalLinkIcon aria-hidden="true" className="size-3.5" />
                      </a>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Subcategory coverage</CardTitle>
            <CardDescription>Configured subcategories and announcements currently parsed.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2">
            {groups.flatMap((group, groupIndex) => group.items.map((item) => (
              <div key={item.id} className="flex items-center gap-2 text-sm">
                <span aria-hidden="true" className="size-2.5 shrink-0 rounded-full" style={{ backgroundColor: GROUP_COLORS[groupIndex % GROUP_COLORS.length] }} />
                <span className="min-w-0 flex-1 truncate" title={item.label}>{item.label}</span>
                <span className="tabular-nums text-xs text-muted-foreground">{itemCounts.get(item.id) ?? 0}</span>
              </div>
            )))}
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
