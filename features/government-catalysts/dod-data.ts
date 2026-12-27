import "server-only"

import { XMLParser } from "fast-xml-parser"
import sourceCatalog from "@/app/(shell)/timeline/government-catalysts/government-sources.json"

type JsonRecord = Record<string, unknown>
type GovernmentGroup = (typeof sourceCatalog.groups)[number]
type GovernmentItem = GovernmentGroup["items"][number]
type GovernmentSource = GovernmentItem["sources"][number]

export interface GovernmentAnnouncement {
  id: string
  groupId: string
  groupLabel: string
  sourceId: string
  sourceLabel: string
  title: string
  date: string
  url: string
  summary: string
  priority: number
}

const CACHE_TTL_MS = 5 * 60_000
const CACHE_VERSION = "government-groups-history-v3"
const MAX_ANNOUNCEMENTS = 1_000
const xmlParser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: "@_",
  trimValues: true,
  parseTagValue: false,
})
let cached: { version: string; expiresAt: number; value: GovernmentAnnouncement[] } | null = null
let pending: Promise<GovernmentAnnouncement[]> | null = null

function isRecord(value: unknown): value is JsonRecord {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}

function text(value: unknown): string {
  if (typeof value === "string" || typeof value === "number") return String(value)
  if (!isRecord(value)) return ""
  if (typeof value["#text"] === "string") return value["#text"]
  if (typeof value.rendered === "string") return value.rendered
  return ""
}

function clean(value: string): string {
  return value
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/<[^>]*>/g, " ")
    .replace(/&nbsp;|&#160;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/\s+/g, " ")
    .trim()
}

function decodeEntities(value: string): string {
  return value
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
}

function arrayOf(value: unknown): unknown[] {
  if (Array.isArray(value)) return value
  return value === undefined || value === null ? [] : [value]
}

function priorityFor(value: string): number {
  const normalized = value.toLowerCase()
  const terms = [
    "contract", "award", "awarded", "funding", "investment", "loan", "grant", "selected",
    "production", "procurement", "agreement", "delivery order", "idiq", "sbir", "sttr",
    "prototype", "task order", "appropriation", "authorization", "approval", "approved",
    "sanction", "entity list", "export control", "trade restriction", "acquisition", "merger",
    "enforcement", "recall", "clearance", "license", "licence", "rate case", "certificate",
    "financial assistance", "cooperative agreement", "subsidy", "investment decision",
  ]
  return terms.reduce((score, term) => score + (normalized.includes(term) ? 1 : 0), 0)
}

function parseDate(value: unknown): string | null {
  const raw = text(value)
  if (!raw) return null
  const parsed = new Date(raw)
  return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString()
}

function announcement(input: {
  group: GovernmentGroup
  sourceId: string
  sourceLabel: string
  title: unknown
  date: unknown
  url: unknown
  summary?: unknown
}): GovernmentAnnouncement | null {
  const title = clean(text(input.title))
  const url = text(input.url)
  const date = parseDate(input.date)
  if (!title || !url || !date) return null
  try {
    const absoluteUrl = new URL(url, "https://www.usa.gov/").toString()
    const summary = clean(text(input.summary))
    return {
      id: `${input.sourceId}:${absoluteUrl}`,
      groupId: input.group.id,
      groupLabel: input.group.label,
      sourceId: input.sourceId,
      sourceLabel: input.sourceLabel,
      title,
      date,
      url: absoluteUrl,
      summary,
      priority: priorityFor(`${title} ${summary}`),
    }
  } catch {
    return null
  }
}

function parseRss(xml: string, group: GovernmentGroup, item: GovernmentItem, source: GovernmentSource): GovernmentAnnouncement[] {
  const sanitizedXml = xml.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "")
  const parsed = xmlParser.parse(sanitizedXml) as JsonRecord
  const rss = isRecord(parsed.rss) ? parsed.rss : {}
  const channel = isRecord(rss.channel) ? rss.channel : isRecord(parsed.feed) ? parsed.feed : {}

  return arrayOf(channel.item ?? channel.entry).flatMap((entry) => {
    if (!isRecord(entry)) return []
    const rawLink = entry.link
    let link: unknown = isRecord(rawLink) ? rawLink["@_href"] ?? rawLink["#text"] : rawLink
    const rawSummary = entry.description ?? entry.summary ?? entry["content:encoded"]
    if (source.label === "NAVAIR News" && /%3cimg|<img/i.test(text(link))) {
      const markup = decodeEntities(text(rawSummary))
      link = markup.match(/<a\b[^>]*href=["']([^"']+)["']/i)?.[1] ?? ""
    }
    const found = announcement({
      group,
      sourceId: item.id,
      sourceLabel: source.label,
      title: entry.title,
      date: entry.pubDate ?? entry.published ?? entry.updated ?? entry.date,
      url: link,
      summary: rawSummary,
    })
    return found ? [found] : []
  })
}

function firstValue(record: JsonRecord, keys: string[]): unknown {
  for (const key of keys) if (record[key] !== undefined && record[key] !== null && record[key] !== "") return record[key]
  return undefined
}

function parseJson(payload: unknown, group: GovernmentGroup, item: GovernmentItem, source: GovernmentSource): GovernmentAnnouncement[] {
  const root = isRecord(payload) ? payload : {}
  const records = Array.isArray(payload) ? payload : arrayOf(root.results ?? root.data ?? root.items ?? root.award)

  return records.flatMap((entry) => {
    if (!isRecord(entry)) return []
    const title = firstValue(entry, ["title", "name", "device_name", "product_description", "award_title", "project_title"])
    const link = firstValue(entry, ["html_url", "url", "link", "packageLink", "web_link", "permalink"])
    const date = firstValue(entry, [
      "publication_date", "publicationDate", "date", "dateIssued", "published", "date_gmt", "decision_date",
      "effective_date", "effectiveDate", "report_date", "action_date", "startDate", "start_date", "award_date",
      "submission_status_date", "FAILDATE", "auctionDate",
    ])
    const summary = firstValue(entry, ["abstract", "summary", "description", "excerpt", "content", "abstractText", "awardeeName"])
    let normalizedLink = link
    if (!normalizedLink && source.url.includes("api.fda.gov")) {
      const identifier = firstValue(entry, ["k_number", "pma_number", "recall_number", "application_number"])
      if (identifier) normalizedLink = source.url
    }
    const found = announcement({
      group,
      sourceId: item.id,
      sourceLabel: source.label,
      title: title ?? summary,
      date,
      url: normalizedLink ?? source.url,
      summary,
    })
    return found ? [found] : []
  })
}

async function fetchSource(group: GovernmentGroup, item: GovernmentItem, source: GovernmentSource): Promise<GovernmentAnnouncement[]> {
  if (!["rss_endpoint", "json_endpoint", "xml_endpoint"].includes(source.type)) return []
  // These are reference datasets, not timestamped announcement streams.
  if (source.coverage === "data" || source.type === "xml_endpoint") return []

  const isRss = source.type === "rss_endpoint"
  const response = await fetch(source.url, {
    signal: AbortSignal.timeout(10_000),
    cache: "no-store",
    headers: {
      "User-Agent": "TALPX Government Catalyst Timeline/1.0",
      Accept: isRss ? "application/rss+xml, application/atom+xml, application/xml, text/xml" : "application/json",
    },
  })
  if (!response.ok) throw new Error(`${source.label} returned HTTP ${response.status}`)
  const body = await response.text()
  return isRss
    ? parseRss(body, group, item, source)
    : parseJson(JSON.parse(body) as unknown, group, item, source)
}

async function mapWithConcurrency<T, R>(values: T[], concurrency: number, task: (value: T) => Promise<R>): Promise<PromiseSettledResult<R>[]> {
  const results: PromiseSettledResult<R>[] = new Array(values.length)
  let nextIndex = 0
  const workers = Array.from({ length: Math.min(concurrency, values.length) }, async () => {
    while (true) {
      const index = nextIndex++
      if (index >= values.length) return
      try {
        results[index] = { status: "fulfilled", value: await task(values[index]!) }
      } catch (reason) {
        results[index] = { status: "rejected", reason }
      }
    }
  })
  await Promise.all(workers)
  return results
}

async function collectAnnouncements(): Promise<GovernmentAnnouncement[]> {
  const uniqueSources = new Map<string, { group: GovernmentGroup; item: GovernmentItem; source: GovernmentSource }>()
  for (const group of sourceCatalog.groups) {
    for (const item of group.items) {
      for (const source of item.sources) {
        if (!["rss_endpoint", "json_endpoint", "xml_endpoint"].includes(source.type)) continue
        const key = `${source.type}:${source.url}`
        if (!uniqueSources.has(key)) uniqueSources.set(key, { group, item, source })
      }
    }
  }

  const results = await mapWithConcurrency([...uniqueSources.values()], 8, ({ group, item, source }) => fetchSource(group, item, source))
  const deduped = new Map<string, GovernmentAnnouncement>()
  for (const result of results) {
    if (result.status !== "fulfilled") continue
    for (const record of result.value) {
      const canonicalUrl = record.url.split("#")[0].replace(/\/$/, "").toLowerCase()
      const current = deduped.get(canonicalUrl)
      if (!current || record.priority > current.priority) deduped.set(canonicalUrl, record)
    }
  }

  return [...deduped.values()]
    .sort((left, right) => right.date.localeCompare(left.date))
    .slice(0, MAX_ANNOUNCEMENTS)
}

export async function loadGovernmentAnnouncements(): Promise<GovernmentAnnouncement[]> {
  const now = Date.now()
  if (cached?.version === CACHE_VERSION && cached.expiresAt > now) return cached.value
  if (pending) return pending
  pending = collectAnnouncements()
    .then((value) => {
      cached = { version: CACHE_VERSION, expiresAt: Date.now() + CACHE_TTL_MS, value }
      return value
    })
    .finally(() => { pending = null })
  return pending
}
