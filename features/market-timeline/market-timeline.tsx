"use client"

import { useEffect, useMemo, useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import { CheckIcon, PinIcon, PlusIcon, RefreshCwIcon } from "lucide-react"

import { Gantt } from "@/components/reui/gantt/gantt"
import type { GanttEvent, GanttResource } from "@/components/reui/gantt/gantt-types"
import { GanttNav } from "@/components/reui/gantt/gantt-nav"
import { GanttView } from "@/components/reui/gantt/gantt-view"
import { Button } from "@/components/ui/button"
import { refreshTimelineData } from "@/features/market-timeline/actions"
import { TimelineSummary } from "@/features/market-timeline/timeline-summary"
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog"
import type { MarketTimelineData, TimelineEvent } from "@/features/market-timeline/data"

const DRIVE_REFRESH_INTERVAL_MS = 5 * 60_000

function localDate(value: string): Date {
  const [year, month, day] = value.slice(0, 10).split("-").map(Number)
  return new Date(year, month - 1, day)
}

function toGanttEvent(event: TimelineEvent): GanttEvent {
  const start = event.allDay ? localDate(event.start) : new Date(event.start)
  const end = event.allDay ? localDate(event.end) : new Date(event.end)

  return {
    ...event,
    start,
    end,
    readOnly: true,
  }
}

function getInitialCenter(start: string, endExclusive: string): Date {
  const center = localDate(start)
  const end = localDate(endExclusive)
  const days = Math.round((end.getTime() - center.getTime()) / 86_400_000)
  center.setDate(center.getDate() + Math.floor(days / 2))
  return center
}

export function MarketTimeline({ data }: { data: MarketTimelineData }) {
  const router = useRouter()
  const [isRefreshing, startRefresh] = useTransition()
  const [selectedResourceIds, setSelectedResourceIds] = useState(
    () => new Set(data.view.selectedResourceIds)
  )
  const [resourceDialogOpen, setResourceDialogOpen] = useState(false)
  const [resourceOrder, setResourceOrder] = useState(
    () => data.resources.map((resource) => resource.id)
  )

  // Re-read the Drive JSON sources while the timeline is open. The route
  // is dynamic, and refresh preserves the mounted Gantt state (viewport,
  // scale, selection, and resource ordering) while replacing its data props.
  useEffect(() => {
    const refresh = () => {
      if (document.visibilityState === "visible") router.refresh()
    }
    const timer = window.setInterval(refresh, DRIVE_REFRESH_INTERVAL_MS)
    return () => window.clearInterval(timer)
  }, [router])
  const pinnedResourceIds = useMemo(
    () => new Set(data.resources.filter((resource) => resource.fixed).map((resource) => resource.id)),
    [data.resources]
  )

  const resources = useMemo<GanttResource[]>(
    () => {
      const byId = new Map(data.resources.map((resource) => [resource.id, resource]))
      return resourceOrder.flatMap((id) => {
        const resource = byId.get(id)
        if (!resource || (!resource.fixed && !selectedResourceIds.has(id))) return []
        return [{
          id: resource.id,
          title: resource.title,
          color: resource.color,
        }]
      })
    },
    [data.resources, resourceOrder, selectedResourceIds]
  )

  const timelineEvents = useMemo(
    () => data.events.filter(
      (event) =>
        selectedResourceIds.has(event.resourceId) ||
        data.resources.find((resource) => resource.id === event.resourceId)?.fixed
    ),
    [data.events, data.resources, selectedResourceIds]
  )
  const events = useMemo(() => timelineEvents.map(toGanttEvent), [timelineEvents])

  const selectedOptionalCount = data.resources.filter(
    (resource) => !resource.fixed && selectedResourceIds.has(resource.id)
  ).length
  const columnsMenu = (
    <Dialog open={resourceDialogOpen} onOpenChange={setResourceDialogOpen}>
      <DialogTrigger
        render={
          <Button
            aria-label="Add or remove timeline resources"
            title="Add or remove resources"
            variant="ghost"
            size="icon-sm"
            className="text-muted-foreground"
          >
            <PlusIcon aria-hidden="true" />
          </Button>
        }
      />
      <DialogContent
        showCloseButton
        className="flex max-h-[85vh] w-[min(80rem,calc(100%-2rem))] max-w-none flex-col gap-4 overflow-hidden rounded-2xl p-6 sm:p-7"
      >
        <DialogHeader className="flex-row items-center justify-between gap-4 pr-8">
          <DialogTitle className="text-xl font-semibold">Add resources</DialogTitle>
          <span className="shrink-0 text-sm text-muted-foreground">
            {selectedOptionalCount} selected · {data.resources.filter((resource) => resource.fixed).length} pinned
          </span>
        </DialogHeader>

        <div className="min-h-0 flex-1 overflow-y-auto border-y py-5">
          <div className="flex flex-wrap gap-2">
                  {data.resources.map((resource) => {
                    if (!resource) return null
                    const selected = resource.fixed || selectedResourceIds.has(resource.id)

                    return (
                      <Button
                        key={resource.id}
                        type="button"
                        variant={selected ? "secondary" : "outline"}
                        aria-pressed={selected}
                        aria-disabled={resource.fixed || undefined}
                        title={resource.fixed ? "This resource is always included" : undefined}
                        onClick={() => {
                          if (resource.fixed) return
                          setSelectedResourceIds((current) => {
                            const next = new Set(current)
                            if (next.has(resource.id)) next.delete(resource.id)
                            else next.add(resource.id)
                            return next
                          })
                        }}
                        className="h-9 rounded-full px-4"
                      >
                        {selected && <CheckIcon aria-hidden="true" className="size-4" />}
                        <span
                          aria-hidden="true"
                          className="size-2 rounded-full"
                          style={{ backgroundColor: resource.color }}
                        />
                        {resource.title}
                        {resource.fixed && (
                          <span className="text-xs text-muted-foreground">Pinned</span>
                        )}
                      </Button>
                    )
                  })}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 text-sm">
          <span className="text-muted-foreground">
            {selectedOptionalCount} optional {selectedOptionalCount === 1 ? "resource" : "resources"} selected
          </span>
          <Button
            type="button"
            variant="ghost"
            disabled={selectedOptionalCount === 0}
            onClick={() => setSelectedResourceIds(new Set(data.resources.filter((resource) => resource.fixed).map((resource) => resource.id)))}
          >
            Clear selection
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  )

  return (
    <div className="flex flex-col gap-4">
      <div className="min-w-0">
    <Gantt
      aria-label="Market Events Timeline"
      className="w-full overflow-hidden rounded-3xl border bg-background text-sm"
      style={{ height: `${180 + resources.length * 48}px` }}
      resources={resources}
      events={events}
      defaultScale={data.view.scale}
      defaultDate={localDate(data.view.anchorDate)}
      defaultZoom={1}
      weekStartsOn={data.view.weekStartsOn}
      nowIndicator
      initialCenter={getInitialCenter(data.view.initialVisibleStart, data.view.initialVisibleEndExclusive)}
      offDays
      offscreenIndicators
      zoomControl
      scrollbars="custom"
      rowCheckboxes={false}
      columnsMenu={columnsMenu}
      renderResourceLabel={({ resource, isGroup }) => (
        <span className="flex min-w-0 items-center gap-2">
          <span className="min-w-0 truncate">{resource.title}</span>
          {!isGroup && pinnedResourceIds.has(resource.id) && (
            <PinIcon aria-hidden="true" className="text-primary size-3.5 shrink-0" />
          )}
        </span>
      )}
      onResourceReorder={(proposal) => {
        setResourceOrder((current) => {
          const reordered = proposal.resources.map((resource) => resource.id)
          const included = new Set(reordered)
          return [...reordered, ...current.filter((id) => !included.has(id))]
        })
      }}
      treePanel={{ width: 280, minWidth: 250, maxWidth: 460, resizable: true, nameColumnWidth: 240 }}
      metrics={{
        laneHeight: 1.5,
        minRowHeight: 3,
        rowPadding: 0.5,
        unitWidths: { month: 4 },
      }}
      classNames={{
        event:
          "rounded-xs bg-(--gantt-event-color)/85 hover:bg-(--gantt-event-color)/95 data-selected:bg-(--gantt-event-color)/95 data-[milestone]:bg-transparent data-[milestone]:hover:bg-transparent data-[milestone]:data-selected:bg-transparent",
      }}
      interactions={{ drag: false, resize: false, selectSlot: false }}
    >
      <div className="relative">
        <GanttNav className="pe-12" />
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-label="Refresh timeline data from Google Drive"
          title="Refresh timeline data from Google Drive"
          disabled={isRefreshing}
          className="absolute end-3 top-1/2 z-40 -translate-y-1/2 text-muted-foreground"
          onClick={() => startRefresh(async () => {
            await refreshTimelineData()
            router.refresh()
          })}
        >
          <RefreshCwIcon className={isRefreshing ? "animate-spin" : undefined} />
        </Button>
      </div>
      <GanttView />
    </Gantt>
      </div>
      <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_340px]">
        <section
          aria-label="Reserved for news feed"
          className="min-h-128 rounded-2xl border bg-card"
        />
        <TimelineSummary events={timelineEvents} resources={data.resources} />
      </div>
    </div>
  )
}
