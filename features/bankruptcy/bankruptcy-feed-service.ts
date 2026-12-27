import { XMLParser } from "fast-xml-parser"

import { BANKRUPTCY_COURTS, BANKRUPTCY_COURT_COUNT, type BankruptcyCourt } from "@/features/bankruptcy/courts"
import { BANKRUPTCY_FILTER_CONFIG } from "@/features/bankruptcy/filter-config"

export type BankruptcyDocketRecord = {
  id: string
  courtCode: string
  courtName: string
  caseNumber: string | null
  debtorName: string | null
  bankruptcyChapter: string | null
  petitionType: string | null
  docketEvent: string | null
  description: string
  descriptionText: string
  descriptionHtml: string
  docketUrl: string | null
  documentUrl: string | null
  guid: string
  publishedAt: string | null
  feedLastBuildDate: string | null
}

export type BankruptcyPayload = {
  records: BankruptcyDocketRecord[]
  metadata: {
    totalConfiguredFeeds: number
    successfulFeeds: number
    failedFeeds: number
    totalRecords: number
    lastSuccessfulRefresh: string | null
    cacheStatus: "hit" | "refreshed"
    cacheTtlMs: number
    courtRefreshIntervalMs: number
    courts: Array<{ code: string; courtName: string; feedType: "full" | "partial" }>
    failedCourts: Array<{ courtCode: string; courtName: string; error: string; servingStaleData: boolean }>
    batchIndex?: number
    batchCount?: number
    loadedFeeds?: number
  }
}

export type BankruptcyFeedStreamEvent = {
  type: "feed"
  records: BankruptcyDocketRecord[]
  metadata: BankruptcyPayload["metadata"]
}


type RawItem = {
  title?: unknown
  link?: unknown
  description?: unknown
  guid?: unknown
  pubDate?: unknown
}
type CourtFeedCache = {
  records: BankruptcyDocketRecord[]
  lastBuildDate: string | null
  etag: string | null
  lastModified: string | null
  lastCheckedAt: number
  lastSuccessfulAt: number | null
  error: string | null
}
type AggregateCache = { records: BankruptcyDocketRecord[]; courts: CourtFeedCache[]; cachedAt: number }

const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: "@_",
  trimValues: true,
  parseTagValue: false,
})
const aggregateTtlMs = positiveInteger(process.env.BANKRUPTCY_CACHE_TTL_MS, 120_000)
const staleRetentionMs = positiveInteger(process.env.BANKRUPTCY_STALE_RETENTION_MS, 6 * 60 * 60 * 1000)
const requestTimeoutMs = positiveInteger(process.env.BANKRUPTCY_REQUEST_TIMEOUT_MS, 10_000)
const retryCount = positiveInteger(process.env.BANKRUPTCY_RETRIES, 2)
const concurrency = Math.min(20, positiveInteger(process.env.BANKRUPTCY_FETCH_CONCURRENCY, 20))
const maxRequestsPerSecond = 20
export const BANKRUPTCY_FEED_BATCH_SIZE = 20
const bankruptcyCasePrefix = /^(?:\d+[:-])?\d{2}-(?:bk-)?\d{4,7}(?:-[a-z0-9]+)?-?\s+/i
const requestStartTimes: number[] = []

const courtCache = new Map<string, CourtFeedCache>()
const courtRequests = new Map<string, Promise<CourtFeedCache>>()
let aggregateCache: AggregateCache | null = null
let aggregateRequest: Promise<AggregateCache> | null = null
let aggregateRequestIsForced = false
let forceRefreshAfterCurrent: Promise<AggregateCache> | null = null

export async function getBankruptcyPayload(filters: {
  court?: string
  chapter?: string
  petitionType?: string
  debtor?: string
} = {}, forceRefresh = false): Promise<BankruptcyPayload> {
  const now = Date.now()
  const isHit = !forceRefresh && aggregateCache !== null && now - aggregateCache.cachedAt < aggregateTtlMs
  const aggregate = isHit && aggregateCache ? aggregateCache : await refreshAggregate(forceRefresh)
  const failedCourts = aggregate.courts.flatMap((court, index) => {
    if (!court.error) return []
    const config = BANKRUPTCY_COURTS[index]
    return [{
      courtCode: config.code,
      courtName: config.courtName,
      error: court.error,
      servingStaleData: court.records.length > 0,
    }]
  })
  const records = filterRecords(aggregate.records, filters)
  const successfulFeeds = BANKRUPTCY_COURT_COUNT - failedCourts.length
  const lastSuccessfulRefresh = aggregate.courts.reduce<number | null>((latest, court) =>
    court.lastSuccessfulAt === null ? latest : Math.max(latest ?? 0, court.lastSuccessfulAt), null)

  return {
    records,
    metadata: {
      totalConfiguredFeeds: BANKRUPTCY_COURT_COUNT,
      successfulFeeds,
      failedFeeds: failedCourts.length,
      totalRecords: records.length,
      lastSuccessfulRefresh: lastSuccessfulRefresh === null ? null : new Date(lastSuccessfulRefresh).toISOString(),
      cacheStatus: isHit ? "hit" : "refreshed",
      cacheTtlMs: aggregateTtlMs,
      courtRefreshIntervalMs: Math.min(...BANKRUPTCY_COURTS.map((court) => court.minimumRefreshMs)),
      courts: BANKRUPTCY_COURTS.map(({ code, courtName, feedType }) => ({ code, courtName, feedType })),
      failedCourts,
    },
  }
}

export async function getBankruptcyBatchPayload(
  batchIndex: number,
  filters: { court?: string; chapter?: string; petitionType?: string; debtor?: string } = {},
  forceRefresh = false,
): Promise<BankruptcyPayload> {
  const batchCount = Math.ceil(BANKRUPTCY_COURT_COUNT / BANKRUPTCY_FEED_BATCH_SIZE)
  const batchCourts = BANKRUPTCY_COURTS.slice(
    batchIndex * BANKRUPTCY_FEED_BATCH_SIZE,
    (batchIndex + 1) * BANKRUPTCY_FEED_BATCH_SIZE,
  )
  if (batchIndex < 0 || batchIndex >= batchCount || batchCourts.length === 0) {
    throw new Error("Bankruptcy feed batch is out of range.")
  }

  const now = Date.now()
  const cacheStatus = !forceRefresh && batchCourts.every((court) => {
    const cached = courtCache.get(court.code)
    return cached && now - cached.lastCheckedAt < court.minimumRefreshMs
  }) ? "hit" : "refreshed"
  const settled = await mapLimited(batchCourts, concurrency, (court) => getCourtFeed(court, forceRefresh))
  const courtResults = settled.map((result, index) => result.status === "fulfilled"
    ? result.value
    : failureCache(batchCourts[index], result.reason, courtCache.get(batchCourts[index].code)))
  const failedCourts = courtResults.flatMap((court, index) => court.error ? [{
    courtCode: batchCourts[index].code,
    courtName: batchCourts[index].courtName,
    error: court.error,
    servingStaleData: court.records.length > 0,
  }] : [])
  const uniqueRecords = new Map<string, BankruptcyDocketRecord>()
  for (const court of courtResults) {
    for (const record of court.records) uniqueRecords.set(`${record.courtCode}\u0000${record.guid}`, record)
  }
  const records = filterRecords([...uniqueRecords.values()].sort((left, right) =>
    (Date.parse(right.publishedAt ?? "") || 0) - (Date.parse(left.publishedAt ?? "") || 0)), filters)
  const lastSuccessfulRefresh = courtResults.reduce<number | null>((latest, court) =>
    court.lastSuccessfulAt === null ? latest : Math.max(latest ?? 0, court.lastSuccessfulAt), null)

  return {
    records,
    metadata: {
      totalConfiguredFeeds: BANKRUPTCY_COURT_COUNT,
      successfulFeeds: batchCourts.length - failedCourts.length,
      failedFeeds: failedCourts.length,
      totalRecords: records.length,
      lastSuccessfulRefresh: lastSuccessfulRefresh === null ? null : new Date(lastSuccessfulRefresh).toISOString(),
      cacheStatus,
      cacheTtlMs: aggregateTtlMs,
      courtRefreshIntervalMs: Math.min(...BANKRUPTCY_COURTS.map((court) => court.minimumRefreshMs)),
      courts: BANKRUPTCY_COURTS.map(({ code, courtName, feedType }) => ({ code, courtName, feedType })),
      failedCourts,
      batchIndex,
      batchCount,
      loadedFeeds: batchCourts.length,
    },
  }
}

export async function* streamBankruptcyFeedResults(forceRefresh = false): AsyncGenerator<BankruptcyFeedStreamEvent> {
  const queue = createAsyncQueue<BankruptcyFeedStreamEvent>()
  const workerCount = Math.min(concurrency, BANKRUPTCY_COURTS.length)
  let nextIndex = 0
  let finishedWorkers = 0
  let loadedFeeds = 0
  let successfulFeeds = 0
  let failedFeeds = 0
  let cacheStatus: "hit" | "refreshed" = "hit"
  let lastSuccessfulRefresh: string | null = null
  const failedCourts = new Map<string, BankruptcyPayload["metadata"]["failedCourts"][number]>()

  const worker = async () => {
    try {
      while (nextIndex < BANKRUPTCY_COURTS.length) {
        const court = BANKRUPTCY_COURTS[nextIndex]
        nextIndex += 1
        const previous = courtCache.get(court.code)
        const servedFromCache = !forceRefresh
          && Boolean(previous)
          && Date.now() - (previous?.lastCheckedAt ?? 0) < court.minimumRefreshMs

        let result: CourtFeedCache
        try {
          result = await getCourtFeed(court, forceRefresh)
        } catch (error) {
          result = failureCache(court, error, previous)
        }

        loadedFeeds += 1
        if (!servedFromCache) cacheStatus = "refreshed"
        if (result.error) {
          failedFeeds += 1
          failedCourts.set(court.code, {
            courtCode: court.code,
            courtName: court.courtName,
            error: result.error,
            servingStaleData: result.records.length > 0,
          })
        } else {
          successfulFeeds += 1
        }
        if (result.lastSuccessfulAt !== null) {
          const timestamp = new Date(result.lastSuccessfulAt).toISOString()
          if (!lastSuccessfulRefresh || timestamp > lastSuccessfulRefresh) lastSuccessfulRefresh = timestamp
        }

        queue.push({
          type: "feed",
          records: [...new Map(result.records.map((record) => [record.guid, record])).values()],
          metadata: {
            totalConfiguredFeeds: BANKRUPTCY_COURT_COUNT,
            successfulFeeds,
            failedFeeds,
            totalRecords: result.records.length,
            lastSuccessfulRefresh,
            cacheStatus,
            cacheTtlMs: aggregateTtlMs,
            courtRefreshIntervalMs: Math.min(...BANKRUPTCY_COURTS.map((item) => item.minimumRefreshMs)),
            courts: BANKRUPTCY_COURTS.map(({ code, courtName, feedType }) => ({ code, courtName, feedType })),
            failedCourts: [...failedCourts.values()],
            loadedFeeds,
          },
        })
      }
    } finally {
      finishedWorkers += 1
      if (finishedWorkers === workerCount) queue.close()
    }
  }

  for (let index = 0; index < workerCount; index += 1) void worker()
  while (true) {
    const item = await queue.next()
    if (item.done) return
    yield item.value
  }
}

async function refreshAggregate(forceRefresh = false): Promise<AggregateCache> {
  if (aggregateRequest) {
    if (!forceRefresh || aggregateRequestIsForced) return aggregateRequest
    if (forceRefreshAfterCurrent) return forceRefreshAfterCurrent
    const inFlight = aggregateRequest
    forceRefreshAfterCurrent = (async () => {
      await inFlight
      return refreshAggregate(true)
    })().finally(() => { forceRefreshAfterCurrent = null })
    return forceRefreshAfterCurrent
  }
  aggregateRequestIsForced = forceRefresh
  aggregateRequest = (async () => {
    const settled = await mapLimited(BANKRUPTCY_COURTS, concurrency, async (court) => getCourtFeed(court, forceRefresh))
    const courts = settled.map((result, index) => result.status === "fulfilled"
      ? result.value
      : failureCache(BANKRUPTCY_COURTS[index], result.reason))
    const unique = new Map<string, BankruptcyDocketRecord>()
    for (const court of courts) {
      for (const record of court.records) unique.set(`${record.courtCode}\u0000${record.guid}`, record)
    }
    const result: AggregateCache = {
      records: [...unique.values()].sort((left, right) => (Date.parse(right.publishedAt ?? "") || 0) - (Date.parse(left.publishedAt ?? "") || 0)),
      courts,
      cachedAt: Date.now(),
    }
    aggregateCache = result
    return result
  })().finally(() => {
    aggregateRequest = null
    aggregateRequestIsForced = false
  })
  return aggregateRequest
}

async function getCourtFeed(court: BankruptcyCourt, forceRefresh = false): Promise<CourtFeedCache> {
  const current = courtCache.get(court.code)
  if (!forceRefresh && current && Date.now() - current.lastCheckedAt < court.minimumRefreshMs) return current
  const existingRequest = courtRequests.get(court.code)
  if (existingRequest) return existingRequest

  const request = fetchCourtFeed(court, current).catch((error: unknown) => failureCache(court, error, current))
  courtRequests.set(court.code, request)
  try {
    const result = await request
    courtCache.set(court.code, result)
    return result
  } finally {
    courtRequests.delete(court.code)
  }
}

async function fetchCourtFeed(court: BankruptcyCourt, previous?: CourtFeedCache): Promise<CourtFeedCache> {
  let lastError: unknown
  for (let attempt = 0; attempt <= retryCount; attempt += 1) {
    try {
      await waitForGlobalRequestSlot()
      const headers = new Headers({ Accept: "application/rss+xml, application/xml, text/xml;q=0.9", "User-Agent": "TALPX Bankruptcy RSS Monitor/1.0" })
      if (previous?.etag) headers.set("If-None-Match", previous.etag)
      if (previous?.lastModified) headers.set("If-Modified-Since", previous.lastModified)
      const response = await fetch(court.feedUrl, { headers, cache: "no-store", signal: AbortSignal.timeout(requestTimeoutMs) })
      const checkedAt = Date.now()

      if (response.status === 304 && previous) {
        return { ...previous, lastCheckedAt: checkedAt, lastSuccessfulAt: checkedAt, error: null }
      }
      if (!response.ok) throw new Error(`HTTP ${response.status}`)
      const contentType = response.headers.get("content-type")?.toLowerCase() ?? ""
      const xml = await response.text()
      if (!looksLikeRss(xml) || (contentType.includes("html") && !contentType.includes("xml"))) {
        throw new Error("The court endpoint did not return an RSS/XML feed.")
      }
      const channel = parseChannel(xml)
      if (!channel) throw new Error("The court endpoint returned invalid RSS/XML.")
      const lastBuildDate = nonEmptyString(channel.lastBuildDate)
      const records = processItems(channel.item, court, lastBuildDate)
      return {
        records,
        lastBuildDate,
        etag: response.headers.get("etag"),
        lastModified: response.headers.get("last-modified"),
        lastCheckedAt: checkedAt,
        lastSuccessfulAt: checkedAt,
        error: null,
      }
    } catch (error) {
      lastError = error
      if (attempt < retryCount) await delay(Math.min(4_000, 400 * 2 ** attempt))
    }
  }
  throw lastError instanceof Error ? lastError : new Error("Court feed request failed.")
}

function parseChannel(xml: string): Record<string, unknown> | null {
  try {
    const value = parser.parse(xml) as { rss?: { channel?: unknown } }
    const channel = value.rss?.channel
    return channel && typeof channel === "object" && !Array.isArray(channel) ? channel as Record<string, unknown> : null
  } catch {
    return null
  }
}

function processItems(rawItems: unknown, court: BankruptcyCourt, lastBuildDate: string | null) {
  const items = Array.isArray(rawItems) ? rawItems : rawItems ? [rawItems] : []
  const records: BankruptcyDocketRecord[] = []

  for (const raw of items) {
    if (!raw || typeof raw !== "object") continue
    const item = raw as RawItem
    const title = nonEmptyString(item.title) ?? ""
    const description = nonEmptyString(item.description) ?? ""
    const plainDescription = stripHtml(decodeNestedEntities(description))
    const chapter = plainDescription.match(/\bchapter\s*:?\s*(7|11|15)(?!\d)/i)?.[1] ?? null
    if (!chapter || !BANKRUPTCY_FILTER_CONFIG.chapters.includes(Number(chapter) as 7 | 11 | 15)) continue

    const decodedTitle = decodeNestedEntities(title)
    const { caseNumber, debtorName } = parseCaseTitle(decodedTitle)
    if (!debtorName || !hasCorporateEntityMarker(decodedTitle)) continue
    const guid = nonEmptyString(item.guid) ?? nonEmptyString(item.link) ?? `${title}|${nonEmptyString(item.pubDate) ?? ""}`
    const documentUrl = extractDocumentUrl(description, court.feedUrl)
    const docketEvent = [...plainDescription.matchAll(/\[([^\]]+)\]/g)].at(-1)?.[1]?.trim() ?? null
    const petitionType = docketEvent?.match(/\b(?:voluntary|involuntary)\s+(?:chapter\s+\d+\s+)?petition\b/i)?.[0] ?? null
    const publishedAt = normalizeDate(item.pubDate)

    const record: BankruptcyDocketRecord = {
      id: `${court.code}:${guid}`,
      courtCode: court.code,
      courtName: court.courtName,
      caseNumber,
      debtorName,
      bankruptcyChapter: chapter,
      petitionType,
      docketEvent,
      description,
      descriptionText: plainDescription,
      descriptionHtml: sanitizeDescriptionHtml(decodeNestedEntities(description), court.feedUrl),
      docketUrl: absoluteHttpUrl(item.link, court.feedUrl),
      documentUrl,
      guid,
      publishedAt,
      feedLastBuildDate: normalizeDate(lastBuildDate),
    }
    records.push(record)
  }

  return records
}

function hasCorporateEntityMarker(title: string) {
  const entityTypes = [...BANKRUPTCY_FILTER_CONFIG.entityTypes].sort((left, right) => right.length - left.length).map(escapeRegExp).join("|")
  return new RegExp(`\\b(?:${entityTypes})\\b`, "iu").test(title)
}

function escapeRegExp(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
}

function parseCaseTitle(title: string) {
  const clean = normalizeWhitespace(title)
  const casePrefix = clean.match(bankruptcyCasePrefix)?.[0]
  if (casePrefix) {
    return {
      caseNumber: casePrefix.trim(),
      debtorName: clean.slice(casePrefix.length).trim() || null,
    }
  }
  const match = clean.match(/^((?:\d{2,4}-)?\d{1,6}(?:-[a-z0-9]+)?)\s+(.+)$/i)
  return { caseNumber: match?.[1] ?? null, debtorName: match?.[2] ?? (clean || null) }
}

function extractDocumentUrl(description: string, baseUrl: string): string | null {
  const decoded = decodeNestedEntities(description)
  const href = decoded.match(/<a\b[^>]*\bhref\s*=\s*["']([^"']+)["']/i)?.[1]
  return href ? absoluteHttpUrl(href, baseUrl) : null
}

function sanitizeDescriptionHtml(value: string, baseUrl: string) {
  const anchorPattern = /<a\b[^>]*\bhref\s*=\s*(["'])(.*?)\1[^>]*>([\s\S]*?)<\/a\s*>/gi
  let cursor = 0
  let result = ""
  for (const match of value.matchAll(anchorPattern)) {
    const index = match.index ?? 0
    result += escapeHtml(stripHtml(value.slice(cursor, index)))
    const url = absoluteHttpUrl(match[2], baseUrl)
    const label = escapeHtml(stripHtml(match[3]))
    result += url ? `<a href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer">${label}</a>` : label
    cursor = index + match[0].length
  }
  result += escapeHtml(stripHtml(value.slice(cursor)))
  return result
}

function stripHtml(value: string) {
  return normalizeWhitespace(value
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<script\b[^>]*>[\s\S]*?<\/script\s*>/gi, " ")
    .replace(/<style\b[^>]*>[\s\S]*?<\/style\s*>/gi, " ")
    .replace(/<[^>]*>/g, " "))
}

function decodeNestedEntities(value: string) {
  const namedEntities: Record<string, string> = {
    amp: "&",
    apos: "'",
    gt: ">",
    lt: "<",
    quot: '"',
    "#39": "'",
  }
  let decoded = value

  // Court feeds sometimes double-encode descriptions, so repeat until stable.
  for (let pass = 0; pass < 4; pass += 1) {
    const next = decoded.replace(/&#x([\da-f]+);|&#(\d+);|&(amp|apos|gt|lt|quot|#39);/gi, (entity, hex: string | undefined, decimal: string | undefined, named: string | undefined) => {
      if (hex || decimal) {
        const codePoint = Number.parseInt(hex ?? decimal ?? "", hex ? 16 : 10)
        try {
          return Number.isFinite(codePoint) ? String.fromCodePoint(codePoint) : entity
        } catch {
          return entity
        }
      }
      return namedEntities[named?.toLowerCase() ?? ""] ?? entity
    })
    if (next === decoded) break
    decoded = next
  }

  return decoded
}

function filterRecords(records: BankruptcyDocketRecord[], filters: { court?: string; chapter?: string; petitionType?: string; debtor?: string }) {
  const court = filters.court?.trim().toLowerCase()
  const chapter = filters.chapter?.trim().toLowerCase()
  const petitionType = filters.petitionType?.trim().toLowerCase()
  const debtor = filters.debtor?.trim().toLowerCase()
  return records.filter((record) => (!court || record.courtCode === court)
    && (!chapter || record.bankruptcyChapter?.toLowerCase() === chapter)
    && (!petitionType || record.petitionType?.toLowerCase() === petitionType)
    && (!debtor || record.debtorName?.toLowerCase().includes(debtor)))
}

function failureCache(court: BankruptcyCourt, error: unknown, previous?: CourtFeedCache): CourtFeedCache {
  const now = Date.now()
  const message = error instanceof Error ? error.message : "Court feed request failed."
  const keepPrevious = previous?.lastSuccessfulAt !== null && previous?.lastSuccessfulAt !== undefined && now - previous.lastSuccessfulAt <= staleRetentionMs
  const failed = {
    records: keepPrevious ? previous.records : [],
    lastBuildDate: keepPrevious ? previous.lastBuildDate : null,
    etag: keepPrevious ? previous.etag : null,
    lastModified: keepPrevious ? previous.lastModified : null,
    lastCheckedAt: now,
    lastSuccessfulAt: keepPrevious ? previous.lastSuccessfulAt : null,
    error: message,
  }
  courtCache.set(court.code, failed)
  return failed
}

async function waitForGlobalRequestSlot() {
  while (true) {
    const now = Date.now()
    while (requestStartTimes.length && now - requestStartTimes[0] >= 1_000) requestStartTimes.shift()
    if (requestStartTimes.length < maxRequestsPerSecond) {
      requestStartTimes.push(now)
      return
    }
    await delay(Math.max(1, requestStartTimes[0] + 1_000 - now))
  }
}

function absoluteHttpUrl(value: unknown, baseUrl: string): string | null {
  const text = nonEmptyString(value)
  if (!text) return null
  try {
    const url = new URL(text, baseUrl)
    return url.protocol === "http:" || url.protocol === "https:" ? url.toString() : null
  } catch {
    return null
  }
}

function normalizeDate(value: unknown) {
  const text = nonEmptyString(value)
  if (!text) return null
  const timestamp = Date.parse(text)
  return Number.isNaN(timestamp) ? null : new Date(timestamp).toISOString()
}

function nonEmptyString(value: unknown): string | null {
  if (value && typeof value === "object" && "#text" in value) {
    return nonEmptyString((value as { "#text"?: unknown })["#text"])
  }
  if (typeof value !== "string" && typeof value !== "number") return null
  const text = String(value).trim()
  return text || null
}

function normalizeWhitespace(value: string) {
  return value.replace(/\s+/g, " ").trim()
}

function escapeHtml(value: string) {
  return value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;").replaceAll("'", "&#39;")
}

function looksLikeRss(value: string) {
  const prefix = value.trimStart().slice(0, 500).toLowerCase()
  return prefix.startsWith("<?xml") || prefix.startsWith("<rss")
}

function positiveInteger(value: string | undefined, fallback: number) {
  const parsed = Number(value)
  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback
}

function delay(milliseconds: number) {
  return new Promise((resolve) => setTimeout(resolve, milliseconds))
}

function createAsyncQueue<T>() {
  const values: T[] = []
  const waiters: Array<(result: IteratorResult<T>) => void> = []
  let closed = false

  return {
    push(value: T) {
      if (closed) return
      const waiter = waiters.shift()
      if (waiter) waiter({ value, done: false })
      else values.push(value)
    },
    close() {
      if (closed) return
      closed = true
      while (waiters.length > 0) waiters.shift()?.({ value: undefined, done: true })
    },
    next(): Promise<IteratorResult<T>> {
      const value = values.shift()
      if (value !== undefined) return Promise.resolve({ value, done: false })
      if (closed) return Promise.resolve({ value: undefined, done: true })
      return new Promise((resolve) => waiters.push(resolve))
    },
  }
}

async function mapLimited<T, R>(items: T[], limit: number, callback: (item: T) => Promise<R>): Promise<PromiseSettledResult<R>[]> {
  const results: PromiseSettledResult<R>[] = new Array(items.length)
  let nextIndex = 0
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (true) {
      const index = nextIndex
      nextIndex += 1
      if (index >= items.length) return
      try {
        results[index] = { status: "fulfilled", value: await callback(items[index]) }
      } catch (reason) {
        results[index] = { status: "rejected", reason }
      }
    }
  }))
  return results
}
