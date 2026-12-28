import { XMLParser } from "fast-xml-parser"
import { NextResponse } from "next/server"
import { isAllowedNewsPublisher, normalizeNewsPublisherAllowlist } from "@/lib/news-feed-publishers"
import { readPublishedJson } from "@/lib/published-data"

const rssEndpoint = "https://news.google.com/rss/search"
const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: "@_",
  trimValues: true,
  parseTagValue: false,
})

type NewsKeyword = { category: string; keyword: string; region: string }
type NewsArticle = {
  id: string
  category: string
  keyword: string
  relatedKeywords: string[]
  title: string
  link: string
  publisher: string
  publisherUrl: string | null
  publishedAt: string | null
  description: string | null
}
type NewsFeedStreamEvent =
  | { type: "meta"; categories: string[]; keywords: NewsKeyword[] }
  | { type: "update"; articles: NewsArticle[]; completed: number; total: number }
  | { type: "complete"; articles: NewsArticle[]; refreshedAt: string; source: string }
  | { type: "error"; error: string }

const timelineNewsSources = [
  ["GPT-political-events.json", "Political Events"],
  ["GPT-conference.json", "Conferences"],
  ["GPT-market-balance.json", "Market Balance"],
] as const

const maxConcurrentRssRequests = 5
const maxRssRequestsPerSecond = 5
const rssRequestStarts: number[] = []
let refreshActive = false

export const dynamic = "force-dynamic"

export async function GET(request: Request) {
  if (refreshActive) {
    return Response.json({ error: "A News Feed refresh is already in progress." }, {
      status: 409,
      headers: { "Cache-Control": "no-store, max-age=0" },
    })
  }
  refreshActive = true

  try {
    const url = new URL(request.url)
    const source = url.searchParams.get("source")
    const timelineData = source === "timeline"
      ? await readTimelineNewsData(url.searchParams.get("date") ?? "")
      : null
    const keywords = timelineData?.keywords ?? await readNewsKeywords()
    const allowedPublishers = normalizeNewsPublisherAllowlist(
      await readPublishedJson<unknown>("news-feed/publishers.json")
    )
    const categories = timelineData?.categories ?? [...new Set(keywords.map(({ category }) => category))]
      .sort((a, b) => a.localeCompare(b))
    const encoder = new TextEncoder()
    let cancelled = false
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        const emit = (event: NewsFeedStreamEvent) => {
          if (!cancelled) controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`))
        }
        void streamNewsFeed(keywords, categories, emit, source === "timeline" ? 60 : 900, allowedPublishers)
          .catch((error: unknown) => {
            emit({ type: "error", error: error instanceof Error ? error.message : "News could not be loaded." })
          })
          .finally(() => {
            refreshActive = false
            if (!cancelled) controller.close()
          })
      },
      cancel() {
        cancelled = true
      },
    })

    return new Response(stream, {
      headers: {
        "Content-Type": "application/x-ndjson; charset=utf-8",
        "Cache-Control": "no-store, no-cache, must-revalidate, no-transform",
        "X-Content-Type-Options": "nosniff",
      },
    })
  } catch (error) {
    refreshActive = false
    console.error("News Feed request failed.", error)
    return NextResponse.json({
      error: error instanceof Error ? error.message : "News could not be loaded.",
    }, { status: 502, headers: { "Cache-Control": "no-store, max-age=0" } })
  }
}

async function readTimelineNewsData(date: string): Promise<{ keywords: NewsKeyword[]; categories: string[] }> {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    throw new Error("A valid local date is required for timeline news.")
  }

  const fileResponses = await Promise.all(timelineNewsSources.map(async ([name, category]) => {
    const value = await readPublishedJson<unknown>(`timeline/${name}`)
    return { value, category }
  }))

  const keywords: NewsKeyword[] = []
  const categories = new Set<string>()
  for (const { value, category } of fileResponses) {
    collectTimelineNewsData(value, date, category, keywords, categories)
  }
  const unique = new Map<string, NewsKeyword>()
  for (const item of keywords) unique.set(`${item.category}\u0000${item.keyword}\u0000${item.region}`, item)
  return {
    keywords: [...unique.values()],
    categories: [...categories].sort((a, b) => a.localeCompare(b)),
  }
}

function collectTimelineNewsData(
  value: unknown,
  date: string,
  category: string,
  keywords: NewsKeyword[],
  categories: Set<string>,
) {
  if (Array.isArray(value)) {
    for (const item of value) collectTimelineNewsData(item, date, category, keywords, categories)
    return
  }
  if (!value || typeof value !== "object") return

  const item = value as Record<string, unknown>
  const rawKeywords = typeof item.news_keywords === "string"
    ? [item.news_keywords]
    : Array.isArray(item.news_keywords)
      ? item.news_keywords.filter((keyword): keyword is string => typeof keyword === "string")
      : []
  const usableKeywords = rawKeywords.map((keyword) => keyword.trim()).filter(Boolean)

  if (usableKeywords.length) {
    categories.add(category)
    if (item.start_date === date) {
      for (const keyword of usableKeywords) {
        keywords.push({
          category,
          keyword,
          region: typeof item.region === "string" ? item.region : "",
        })
      }
    }
  }

  for (const nested of Object.values(item)) {
    collectTimelineNewsData(nested, date, category, keywords, categories)
  }
}

async function streamNewsFeed(
  keywords: NewsKeyword[],
  categories: string[],
  emit: (event: NewsFeedStreamEvent) => void,
  cacheSeconds: number,
  allowedPublishers: ReadonlySet<string>,
) {
  emit({ type: "meta", categories, keywords })
  let queueStopped = false
  const unique = new Map<string, NewsArticle>()
  await mapLimit(keywords, maxConcurrentRssRequests, async (item) => {
    const allowed = await waitForRssRequestSlot(() => queueStopped)
    if (!allowed || queueStopped) return null

    const response = await fetch(googleNewsUrl(item), {
      next: { revalidate: cacheSeconds },
      headers: { "User-Agent": "Monitor News Feed/1.0" },
    })
    if (response.status === 429 || response.status === 403) {
      queueStopped = true
      return null
    }
    if (!response.ok) return null
    return parseFeed(await response.text(), item, allowedPublishers)
  }, () => queueStopped, (feed, completed) => {
    if (feed) {
      for (const article of feed) {
        const key = normalizeArticleUrl(article.link) || `${article.title.toLowerCase()}|${article.publisher.toLowerCase()}`
        const existing = unique.get(key)
        if (!existing) unique.set(key, article)
        else {
          existing.relatedKeywords = [...new Set([...existing.relatedKeywords, article.keyword])]
          if (!existing.description && article.description) existing.description = article.description
        }
      }
    }
    emit({ type: "update", articles: sortedArticles(unique), completed, total: keywords.length })
  })

  emit({ type: "complete", articles: sortedArticles(unique), refreshedAt: new Date().toISOString(), source: "Google News RSS" })
}

function sortedArticles(unique: Map<string, NewsArticle>) {
  return [...unique.values()].sort((left, right) =>
    (Date.parse(right.publishedAt ?? "") || 0) - (Date.parse(left.publishedAt ?? "") || 0),
  )
}

async function readNewsKeywords(): Promise<NewsKeyword[]> {
  const value: unknown = await readPublishedJson<unknown>("news-feed/keywords.json")
  if (!Array.isArray(value)) throw new Error("News keywords JSON must contain an array.")

  return value.flatMap((entry): NewsKeyword[] => {
    if (!entry || typeof entry !== "object") return []
    const item = entry as Record<string, unknown>
    const keyword = typeof item.keyword === "string" ? item.keyword.trim() : ""
    if (!keyword || item.active !== true) return []
    return [{
      category: typeof item.category === "string" && item.category.trim() ? item.category.trim() : "General",
      keyword,
      region: typeof item.region === "string" ? item.region.trim() : "",
    }]
  })
}

function googleNewsUrl({ keyword, region }: NewsKeyword) {
  const settings = regionSettings(region)
  const query = settings.appendRegion && region ? `${keyword} ${region}` : keyword
  const params = new URLSearchParams({ q: query, hl: settings.hl, gl: settings.gl, ceid: settings.ceid })
  return `${rssEndpoint}?${params}`
}

function regionSettings(region: string) {
  const normalized = region.trim().toLowerCase().replace(/[_-]/g, " ")
  const settings: Record<string, { hl: string; gl: string; ceid: string }> = {
    us: { hl: "en-US", gl: "US", ceid: "US:en" },
    usa: { hl: "en-US", gl: "US", ceid: "US:en" },
    "united states": { hl: "en-US", gl: "US", ceid: "US:en" },
    canada: { hl: "en-CA", gl: "CA", ceid: "CA:en" },
    ca: { hl: "en-CA", gl: "CA", ceid: "CA:en" },
    uk: { hl: "en-GB", gl: "GB", ceid: "GB:en" },
    "united kingdom": { hl: "en-GB", gl: "GB", ceid: "GB:en" },
    europe: { hl: "en-GB", gl: "GB", ceid: "GB:en" },
    australia: { hl: "en-AU", gl: "AU", ceid: "AU:en" },
    japan: { hl: "en-JP", gl: "JP", ceid: "JP:en" },
    india: { hl: "en-IN", gl: "IN", ceid: "IN:en" },
    singapore: { hl: "en-SG", gl: "SG", ceid: "SG:en" },
    "asia pacific": { hl: "en-SG", gl: "SG", ceid: "SG:en" },
    "middle east": { hl: "en-AE", gl: "AE", ceid: "AE:en" },
    africa: { hl: "en-ZA", gl: "ZA", ceid: "ZA:en" },
    global: { hl: "en-US", gl: "US", ceid: "US:en" },
    worldwide: { hl: "en-US", gl: "US", ceid: "US:en" },
  }
  const matched = settings[normalized]
  if (matched) return { ...matched, appendRegion: false }
  if (/^[a-z]{2}$/i.test(region.trim())) {
    const code = region.trim().toUpperCase()
    return { hl: `en-${code}`, gl: code, ceid: `${code}:en`, appendRegion: false }
  }
  return { hl: "en-US", gl: "US", ceid: "US:en", appendRegion: Boolean(region.trim()) }
}

async function mapLimit<T, R>(
  items: T[],
  concurrency: number,
  worker: (item: T) => Promise<R | null>,
  shouldStop: () => boolean = () => false,
  onSettled: (result: R | null, completed: number) => void = () => undefined,
): Promise<R[]> {
  const results = new Array<R | null>(items.length).fill(null)
  let nextIndex = 0
  let completed = 0
  await Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, async () => {
    while (!shouldStop() && nextIndex < items.length) {
      const index = nextIndex++
      let result: R | null = null
      try {
        result = await worker(items[index])
      } catch {
        result = null
      }
      results[index] = result
      onSettled(result, ++completed)
    }
  }))
  return results.filter((result): result is R => result !== null)
}

async function waitForRssRequestSlot(shouldStop: () => boolean): Promise<boolean> {
  while (!shouldStop()) {
    const now = Date.now()
    while (rssRequestStarts.length && now - rssRequestStarts[0] >= 1_000) rssRequestStarts.shift()
    if (rssRequestStarts.length < maxRssRequestsPerSecond) {
      rssRequestStarts.push(now)
      return true
    }
    await new Promise((resolve) => setTimeout(resolve, Math.max(1, rssRequestStarts[0] + 1_000 - now)))
  }
  return false
}

function parseFeed(xml: string, keyword: NewsKeyword, allowedPublishers: ReadonlySet<string>): NewsArticle[] {
  const items = parser.parse(xml)?.rss?.channel?.item
  return asArray(items).flatMap((item) => {
    const title = xmlText(item.title)
    const link = xmlText(item.link)
    if (!title || !link) return []
    const source = item.source
    const publisher = xmlText(source)
    if (!isAllowedNewsPublisher(publisher, allowedPublishers)) return []
    const publisherUrl = source && typeof source === "object" ? stringOrNull(source["@_url"]) : null
    const timestamp = Date.parse(xmlText(item.pubDate))
    const description = meaningfulDescription(xmlText(item.description), title, publisher)
    return [{
      id: normalizeArticleUrl(link) || `${title}|${publisher}`,
      category: keyword.category,
      keyword: keyword.keyword,
      relatedKeywords: [keyword.keyword],
      title,
      link,
      publisher,
      publisherUrl,
      publishedAt: Number.isFinite(timestamp) ? new Date(timestamp).toISOString() : null,
      description,
    }]
  })
}

function meaningfulDescription(value: string, title: string, publisher: string) {
  const clean = value.replace(/<[^>]*>/g, " ").replace(/&nbsp;/gi, " ").replace(/\s+/g, " ").trim()
  if (clean.length < 45 || clean.toLowerCase() === title.toLowerCase() || clean.toLowerCase() === publisher.toLowerCase()) return null
  return clean
}

function normalizeArticleUrl(value: string) {
  try {
    const url = new URL(value)
    url.hash = ""
    url.search = ""
    return url.toString().replace(/\/$/, "")
  } catch {
    return value.trim()
  }
}

function asArray<T>(value: T | T[] | null | undefined): T[] {
  if (value == null) return []
  return Array.isArray(value) ? value : [value]
}

function xmlText(value: unknown): string {
  if (typeof value === "string") return value.trim()
  if (value && typeof value === "object") {
    const record = value as Record<string, unknown>
    return String(record["#text"] ?? record["__cdata"] ?? "").trim()
  }
  return ""
}

function stringOrNull(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value.trim() : null
}

