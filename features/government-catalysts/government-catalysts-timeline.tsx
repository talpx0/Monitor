"use client"

import { useMemo, useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import { ExternalLinkIcon, RefreshCwIcon } from "lucide-react"

import { Gantt } from "@/components/reui/gantt/gantt"
import type { GanttEvent, GanttResource } from "@/components/reui/gantt/gantt-types"
import { GanttNav } from "@/components/reui/gantt/gantt-nav"
import { GanttView } from "@/components/reui/gantt/gantt-view"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { getDateTimeFormatter } from "@/lib/intl-formatters"
import type { GovernmentAnnouncement } from "@/features/government-catalysts/dod-data"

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

export function GovernmentCatalystsTimeline({
  groups,
  announcements,
}: {
  groups: DodGroup[]
  announcements: GovernmentAnnouncement[]
}) {
  const router = useRouter()
  const [isRefreshing, startRefresh] = useTransition()
  const [selectedGroupId, setSelectedGroupId] = useState("all")
  // The group selector below filters only the news feed; keep the Gantt's
  // resource tree and event set stable when the feed filter changes.
  const visibleGroups = groups
  const todaysAnnouncements = announcements.filter((announcement) => dateInNewYork(announcement.date) === todayInNewYork())
  const visibleAnnouncements = selectedGroupId === "all"
    ? todaysAnnouncements
    : todaysAnnouncements.filter((announcement) => announcement.groupId === selectedGroupId)
  const items = visibleGroups.flatMap((group) => group.items)

  const resources = useMemo<GanttResource[]>(() => groups.map((group, groupIndex) => ({
    id: group.id,
    title: group.label,
    color: GROUP_COLORS[groupIndex % GROUP_COLORS.length],
    children: group.items.map((item) => ({
      id: item.id,
      title: item.label,
      color: GROUP_COLORS[groupIndex % GROUP_COLORS.length],
    })),
  })), [groups])

  const events: GanttEvent<AnnouncementEventData>[] = announcements.map((announcement) => {
    const start = dateInNewYork(announcement.date)
    return {
      id: announcement.id,
      title: announcement.title,
      start: new Date(`${start}T00:00:00`),
      end: new Date(`${nextDate(start)}T00:00:00`),
      allDay: true,
      resourceId: announcement.sourceId,
      color: announcement.priority >= 2 ? "#f59e0b" : GROUP_COLORS[visibleGroups.findIndex((group) => group.id === announcement.groupId) % GROUP_COLORS.length],
      priority: announcement.priority,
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
          defaultCollapsedGroups={groups.map((group) => group.id)}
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
              onClick={() => startRefresh(() => router.refresh())}
            >
              <RefreshCwIcon className={isRefreshing ? "animate-spin" : undefined} />
            </Button>
          </div>
          <GanttView />
        </Gantt>
      </div>

      <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_340px]">
        <Card className="h-auto min-h-128 min-w-0 gap-0 p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b pb-3">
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
            <div className="flex items-center gap-3 text-xs text-muted-foreground">
              <span>Today · {visibleAnnouncements.length} {visibleAnnouncements.length === 1 ? "item" : "items"}</span>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-label="Refresh today's government announcements"
                title="Refresh today's announcements"
                disabled={isRefreshing}
                onClick={() => startRefresh(() => router.refresh())}
              >
                <RefreshCwIcon className={isRefreshing ? "animate-spin" : undefined} />
              </Button>
            </div>
          </div>
          <div className="min-h-0 pt-2">
            {visibleAnnouncements.length === 0 ? (
              <div className="px-4 py-12 text-center text-sm text-muted-foreground">No government announcements for today in this group.</div>
            ) : (
              <ul className="panel-scroll-area max-h-128 divide-y divide-border overflow-y-auto">
                {visibleAnnouncements.map((announcement) => (
                  <li key={announcement.id} className="flex min-w-0 flex-col gap-2 px-2 py-3 sm:flex-row sm:items-start sm:justify-between sm:gap-6">
                    <div className="min-w-0 flex-1">
                      <div className="mb-1 flex flex-wrap items-center gap-2">
                        <span className="text-xs font-medium text-muted-foreground">{itemsById.get(announcement.sourceId)?.label ?? announcement.sourceLabel} · {announcement.groupLabel}</span>
                        {announcement.priority > 0 && <Badge variant={announcement.priority >= 2 ? "default" : "outline"} className="h-5 px-1.5 text-[10px]">Potential catalyst</Badge>}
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
            <CardTitle className="text-base">Group coverage</CardTitle>
            <CardDescription>Configured organizations and announcements currently parsed.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2">
            {groups.map((group, index) => (
              <div key={group.id} className="flex items-center gap-2 text-sm">
                <span aria-hidden="true" className="size-2.5 shrink-0 rounded-full" style={{ backgroundColor: GROUP_COLORS[index % GROUP_COLORS.length] }} />
                <span className="min-w-0 flex-1 truncate" title={group.label}>{group.label}</span>
                <span className="tabular-nums text-xs text-muted-foreground">{announcements.filter((item) => item.groupId === group.id).length}</span>
              </div>
            ))}
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
