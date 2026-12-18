import "server-only"

import timelineConfig from "@/features/market-timeline/config.json"

export interface TimelineResource {
  id: string
  title: string
  color: string
  fixed: boolean
}

export interface TimelineEvent {
  id: string
  title: string
  start: string
  end: string
  allDay: boolean
  resourceId: string
  color: string
  priority?: number
}

export interface TimelineView {
  scale: "day" | "week" | "month" | "quarter" | "year"
  anchorDate: string
  initialVisibleStart: string
  initialVisibleEndExclusive: string
  weekStartsOn: 0 | 1 | 2 | 3 | 4 | 5 | 6
  selectedResourceIds: string[]
}

export interface MarketTimelineData {
  resources: TimelineResource[]
  events: TimelineEvent[]
  view: TimelineView
}

type ResourceConfig = TimelineResource

interface TimelineConfig {
  resources: ResourceConfig[]
  view: TimelineView
}

type JsonRecord = Record<string, unknown>

function isRecord(value: unknown): value is JsonRecord {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}

function dateOnly(value: string): string {
  return value.slice(0, 10)
}

function plusMinutes(value: string, minutes: number): string {
  return new Date(new Date(value).getTime() + minutes * 60_000).toISOString()
}

function nextDate(value: string): string {
  const date = new Date(`${dateOnly(value)}T00:00:00.000Z`)
  date.setUTCDate(date.getUTCDate() + 1)
  return date.toISOString().slice(0, 10)
}

function createEvent(input: {
  id: string
  title: string
  resource: ResourceConfig
  date: string
  startTime?: string | null
  endTime?: string | null
  allDay?: boolean
  priority?: number
}): TimelineEvent {
  const allDay = input.allDay ?? !input.startTime
  const start = allDay ? dateOnly(input.date) : new Date(input.startTime!).toISOString()
  const end = allDay
    ? nextDate(input.date)
    : input.endTime
      ? new Date(input.endTime).toISOString()
      : plusMinutes(start, 30)

  return {
    id: `${input.resource.id}:${input.id}`,
    title: input.title,
    start,
    end,
    allDay,
    resourceId: input.resource.id,
    color: input.resource.color,
    ...(input.priority === undefined ? {} : { priority: input.priority }),
  }
}

function mapCorporateEvents(value: unknown, resource: ResourceConfig): TimelineEvent[] {
  if (!Array.isArray(value)) throw new Error("corporate-events.json must contain an array.")
  return value.flatMap((item, index) => {
    if (!isRecord(item)) return []
    const date = typeof item.date === "string" ? item.date : ""
    if (!date) return []
    const time = typeof item.start_time === "string" ? item.start_time : null
    const ticker = typeof item.ticker === "string" ? item.ticker : ""
    const title = typeof item.title === "string" ? item.title : "Corporate event"
    const status = typeof item.status === "string" ? item.status : ""
    return [createEvent({
      id: String(item.id ?? index),
      title: `${ticker ? `${ticker} · ` : ""}${title}${status && status !== "scheduled" ? ` (${status})` : ""}`,
      resource,
      date,
      startTime: time,
    })]
  })
}

function mapPoliticalEvents(value: unknown, resource: ResourceConfig): TimelineEvent[] {
  if (!Array.isArray(value)) throw new Error("political-events.json must contain an array.")
  return value.flatMap((item, index) => {
    if (!isRecord(item) || typeof item.start_date !== "string") return []
    const allDay = item.all_day === true
    const start = dateOnly(item.start_date)
    const inclusiveEnd = typeof item.end_date === "string" ? dateOnly(item.end_date) : start
    const event = createEvent({
      id: String(item.id ?? index),
      title: typeof item.title === "string" ? item.title : "Political event",
      resource,
      date: start,
      allDay,
    })
    if (allDay) event.end = nextDate(inclusiveEnd)
    return [event]
  })
}

function mapMacroeconomicEvents(value: unknown, resource: ResourceConfig): TimelineEvent[] {
  if (!isRecord(value) || !Array.isArray(value.events)) {
    throw new Error("macroeconomic.json must contain an events array.")
  }
  return value.events.flatMap((item, index) => {
    if (!isRecord(item)) return []
    const startTime = typeof item.start_utc === "string" ? item.start_utc : null
    const date = typeof item.date_et === "string"
      ? item.date_et
      : startTime
        ? dateOnly(startTime)
        : ""
    if (!date) return []
    const endTime = typeof item.end_utc === "string" ? item.end_utc : null
    const impact = item.market_impact === "high" ? 3 : item.market_impact === "medium" ? 2 : 1
    return [createEvent({
      id: String(item.id ?? index),
      title: typeof item.title === "string" ? item.title : "Macro event",
      resource,
      date,
      startTime: item.all_day === true ? null : startTime,
      endTime,
      allDay: item.all_day === true,
      priority: impact,
    })]
  })
}

const TIMELINE_FILES: Record<string, string> = {
  macro: "macroeconomic.json",
  political: "political-events.json",
  corporate: "corporate-events.json",
}

async function readGitHubJson(fileName: string): Promise<unknown> {
  const url = `https://raw.githubusercontent.com/talpx0/Monitor/main/data/timeline/${fileName}`
  const response = await fetch(url, { cache: "no-store" })
  if (!response.ok) throw new Error(`Could not load ${fileName} from GitHub (${response.status}).`)
  return response.json()
}

export async function loadMarketTimelineData(): Promise<MarketTimelineData> {
  const { resources: resourceConfig, view } = timelineConfig as TimelineConfig
  const dataByResource = await Promise.all(resourceConfig.map(async (resource) => {
    const fileName = TIMELINE_FILES[resource.id]
    if (!fileName) throw new Error(`No GitHub timeline JSON is configured for resource ${resource.id}.`)
    const file = await readGitHubJson(fileName)
    const events = resource.id === "macro"
      ? mapMacroeconomicEvents(file, resource)
      : resource.id === "political"
        ? mapPoliticalEvents(file, resource)
        : mapCorporateEvents(file, resource)
    return { resource, events }
  }))

  return {
    resources: dataByResource.map(({ resource }) => ({
      id: resource.id,
      title: resource.title,
      color: resource.color,
      fixed: resource.fixed,
    })),
    events: dataByResource.flatMap(({ events }) => events),
    view,
  }
}
