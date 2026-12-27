"use client"

import { ArrowDownWideNarrowIcon, ArrowRightIcon, ArrowUpWideNarrowIcon, ChevronUpIcon, Clock3Icon, FilterXIcon, LoaderCircleIcon, RefreshCwIcon } from "lucide-react"
import { useCallback, useEffect, useMemo, useRef, useState } from "react"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { PanelScrollArea } from "@/components/ui/panel-scroll-area"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Skeleton } from "@/components/ui/skeleton"
import { NewsFeedToolbar } from "@/features/news-feed/news-feed-toolbar"
import { isAllowedNewsPublisher } from "@/lib/news-feed-publishers"
import { getDateTimeFormatter } from "@/lib/intl-formatters"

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

type NewsPayload = { categories: string[]; keywords: NewsKeyword[]; articles: NewsArticle[]; refreshedAt: string }
type NewsFeedStreamEvent =
  | { type: "meta"; categories: string[]; keywords: NewsKeyword[] }
  | { type: "update"; articles: NewsArticle[]; completed: number; total: number }
  | { type: "complete"; articles: NewsArticle[]; refreshedAt: string; source: string }
  | { type: "error"; error: string }
const PAGE_SIZE = 12
const ALL_CATEGORIES = "All categories"
const AUTO_REFRESH_INTERVAL = 900_000
const TIMELINE_REFRESH_INTERVAL = 60_000
const NEWS_CACHE_DB = "monitor-news-feed"
const NEWS_CACHE_STORE = "cache"
const NEWS_CACHE_KEY = "latest-whitelist-v1"
const NEWS_CACHE_TTL = 30 * 60 * 1_000

type CachedNewsPayload = { key: string; cachedAt: number; payload: NewsPayload }

export function NewsFeedPage({ todayOnly = false, embedded = false, keywordSource = "sheet" }: { todayOnly?: boolean; embedded?: boolean; keywordSource?: "sheet" | "timeline" } = {}) {
  const pageSize = embedded ? 5 : PAGE_SIZE
  const refreshInterval = keywordSource === "timeline" ? TIMELINE_REFRESH_INTERVAL : AUTO_REFRESH_INTERVAL
  const [payload, setPayload] = useState<NewsPayload | null>(null)
  const [category, setCategory] = useState(ALL_CATEGORIES)
  const [selectedKeyword, setSelectedKeyword] = useState("")
  const [sortOrder, setSortOrder] = useState<"newest" | "oldest">("newest")
  const [excludedPublishers, setExcludedPublishers] = useState<string[]>([])
  const [visibleCount, setVisibleCount] = useState(pageSize)
  const [todayKey, setTodayKey] = useState(getLocalTodayKey)
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const refreshInProgress = useRef(false)
  const lastRefreshStartedAt = useRef(0)
  const cacheWritePending = useRef(false)

  const refresh = useCallback(async (initial = false) => {
    if (refreshInProgress.current) return
    refreshInProgress.current = true
    lastRefreshStartedAt.current = Date.now()
    if (initial) setLoading(true)
    else setRefreshing(true)
    try {
      const endpoint = keywordSource === "timeline"
        ? `/api/news-feed?source=timeline&date=${todayKey}`
        : "/api/news-feed"
      const response = await fetch(endpoint, { cache: "no-store" })
      if (!response.ok) {
        const result = await response.json() as { error?: string }
        throw new Error(result.error || "News feed could not be refreshed.")
      }
      if (!response.body) throw new Error("News feed stream is unavailable.")

      const reader = response.body.getReader()
      const decoder = new TextDecoder()
      let buffer = ""
      let categories: string[] = []
      let keywords: NewsKeyword[] = []
      const applyEvent = (event: NewsFeedStreamEvent) => {
        if (event.type === "meta") {
          categories = event.categories
          keywords = event.keywords
          setPayload((current) => ({
            categories: event.categories,
            keywords: event.keywords,
            articles: current?.articles ?? [],
            refreshedAt: current?.refreshedAt ?? "",
          }))
        } else if (event.type === "update") {
          setPayload((current) => ({
            categories: current?.categories ?? [],
            keywords: current?.keywords ?? [],
            articles: mergeArticles(current?.articles ?? [], event.articles.filter((article) => isAllowedNewsPublisher(article.publisher))),
            refreshedAt: current?.refreshedAt ?? "",
          }))
        } else if (event.type === "complete") {
          const completedPayload: NewsPayload = {
            categories,
            keywords,
            articles: event.articles.filter((article) => isAllowedNewsPublisher(article.publisher)),
            refreshedAt: event.refreshedAt,
          }
          setPayload(completedPayload)
          cacheWritePending.current = true
          setError(null)
        } else {
          cacheWritePending.current = false
          setError(event.error)
        }
      }

      const consumeLine = (line: string) => {
        if (!line.trim()) return
        applyEvent(JSON.parse(line) as NewsFeedStreamEvent)
      }

      while (true) {
        const { value, done } = await reader.read()
        buffer += decoder.decode(value, { stream: !done })
        const lines = buffer.split("\n")
        buffer = lines.pop() ?? ""
        for (const line of lines) consumeLine(line)
        if (done) break
      }
      consumeLine(buffer)
    } catch (cause) {
      cacheWritePending.current = false
      setError(cause instanceof Error ? cause.message : "News feed could not be loaded.")
    } finally {
      refreshInProgress.current = false
      setLoading(false)
      setRefreshing(false)
    }
  }, [keywordSource, todayKey])

  useEffect(() => {
    let active = true
    lastRefreshStartedAt.current = Date.now()
    if (keywordSource === "timeline") {
      setPayload(null)
      setCategory(ALL_CATEGORIES)
      setSelectedKeyword("")
      setVisibleCount(pageSize)
      setLoading(true)
      void refresh(true)
    } else void readNewsFeedCache().then((cached) => {
      if (!active || refreshInProgress.current) return
      if (cached) {
        setPayload(cached.payload)
        setLoading(false)
        lastRefreshStartedAt.current = cached.cachedAt
        return
      }
      void refresh(true)
    }).catch(() => {
      if (active) void refresh(true)
    })
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") void refresh()
    }, refreshInterval)
    const refreshWhenVisible = () => {
      if (document.visibilityState === "visible" && Date.now() - lastRefreshStartedAt.current >= refreshInterval) {
        void refresh()
      }
    }
    document.addEventListener("visibilitychange", refreshWhenVisible)
    return () => {
      active = false
      window.clearInterval(timer)
      document.removeEventListener("visibilitychange", refreshWhenVisible)
    }
  }, [keywordSource, refresh, refreshInterval])

  useEffect(() => {
    if (keywordSource !== "timeline") return
    const timer = window.setInterval(() => setTodayKey(getLocalTodayKey()), 60_000)
    return () => window.clearInterval(timer)
  }, [keywordSource])

  const articles = useMemo(() => {
    const all = payload?.articles ?? []
    return all.filter((article) => {
      const matchesCategory = category === ALL_CATEGORIES || article.category === category
      const matchesKeyword = !selectedKeyword || article.keyword === selectedKeyword || article.relatedKeywords.includes(selectedKeyword)
      const matchesPublisher = !excludedPublishers.includes(article.publisher)
      return matchesCategory && matchesKeyword && matchesPublisher && (!todayOnly || isPublishedToday(article.publishedAt))
    })
  }, [category, excludedPublishers, payload, selectedKeyword, todayOnly])
  const publishers = useMemo(() => [...new Set((payload?.articles ?? []).map((article) => article.publisher))].sort((left, right) => left.localeCompare(right)), [payload])
  const visibleKeywords = useMemo(() => {
    const keywords = payload?.keywords ?? []
    return category === ALL_CATEGORIES ? keywords : keywords.filter((item) => item.category === category)
  }, [category, payload])
  const keywordGroups = useMemo(() => {
    const groups = new Map<string, NewsKeyword[]>()
    for (const item of visibleKeywords) {
      const group = groups.get(item.category) ?? []
      group.push(item)
      groups.set(item.category, group)
    }
    return [...groups]
  }, [visibleKeywords])
  const isLoading = loading || refreshing
  const sortedArticles = useMemo(() => [...articles].sort((left, right) => {
    const leftTime = Date.parse(left.publishedAt ?? "") || 0
    const rightTime = Date.parse(right.publishedAt ?? "") || 0
    return sortOrder === "newest" ? rightTime - leftTime : leftTime - rightTime
  }), [articles, sortOrder])
  const sortedPayloadArticles = useMemo(() => [...(payload?.articles ?? [])].sort((left, right) => {
    const leftTime = Date.parse(left.publishedAt ?? "") || 0
    const rightTime = Date.parse(right.publishedAt ?? "") || 0
    return sortOrder === "newest" ? rightTime - leftTime : leftTime - rightTime
  }), [payload, sortOrder])
  const visibleArticles = (isLoading ? articles : sortedArticles).slice(0, visibleCount)
  const showInitialSkeleton = loading && !payload?.articles.length
  const articleListClass = embedded
    ? "min-w-0 divide-y divide-border"
    : "panel-scroll-area -me-4 min-h-0 flex-1 divide-y divide-border overflow-y-auto pe-4 sm:-me-5 sm:pe-5"
  const loadingListClass = embedded
    ? "divide-y divide-border"
    : "panel-scroll-area -me-4 min-h-0 flex-1 divide-y divide-border overflow-y-auto pe-4 sm:-me-5 sm:pe-5"

  function togglePublisher(publisher: string, checked: boolean) {
    setExcludedPublishers((current) => checked
      ? current.filter((item) => item !== publisher)
      : current.includes(publisher) ? current : [...current, publisher])
    setVisibleCount(pageSize)
  }

  useEffect(() => {
    if (!cacheWritePending.current || isLoading || !payload) return
    cacheWritePending.current = false
    if (keywordSource !== "timeline") {
      void writeNewsFeedCache({ ...payload, articles: sortedPayloadArticles }).catch(() => {})
    }
  }, [isLoading, keywordSource, payload, sortedPayloadArticles])

  return (
    <div className={embedded ? "min-h-0 min-w-0" : "grid min-h-0 min-w-0 flex-1 items-start gap-4 md:grid-cols-[minmax(0,1fr)_minmax(220px,260px)] lg:grid-cols-[minmax(0,1fr)_340px]"}>
      {!embedded && <NewsFeedToolbar publishers={publishers} excludedPublishers={excludedPublishers} onTogglePublisher={togglePublisher} />}
      <Card className={embedded
        ? "h-auto min-h-128 min-w-0 gap-0 p-4 sm:p-5"
        : "min-h-0 min-w-0 gap-0 p-4 sm:p-5 md:sticky md:top-14 md:h-[calc(100dvh-7.5rem)]"}>
        {showInitialSkeleton ? (
          <div className="flex flex-wrap items-center justify-between gap-3 border-b pb-3" aria-hidden="true">
            <div className="flex items-center gap-2">
              <Skeleton className="h-4 w-14" />
              <Skeleton className="h-8 w-44 rounded-lg" />
            </div>
            <div className="flex items-center gap-3">
              <Skeleton className="h-4 w-32" />
              <Skeleton className="size-7 rounded-md" />
              <Skeleton className="size-7 rounded-md" />
            </div>
          </div>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-3 border-b pb-3">
            <label className="flex items-center gap-2 text-sm text-muted-foreground">
              <span>Category</span>
              <Select value={category} onValueChange={(value) => { if (value) { setCategory(value); setSelectedKeyword(""); setVisibleCount(pageSize) } }}>
                <SelectTrigger className="min-w-44" aria-label="Filter news by category"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value={ALL_CATEGORIES}>{ALL_CATEGORIES}</SelectItem>
                  {(payload?.categories ?? []).map((item) => <SelectItem key={item} value={item}>{item}</SelectItem>)}
                </SelectContent>
              </Select>
            </label>
            <div className="flex items-center gap-3 text-xs text-muted-foreground">
              <Button variant="ghost" size="icon-sm" aria-label="Refresh news" title="Refresh news" disabled={refreshing} onClick={() => void refresh()}>
                <RefreshCwIcon className={refreshing ? "animate-spin" : undefined} />
              </Button>
              {payload?.refreshedAt && <LiveRelativeTime value={payload.refreshedAt} />}
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label={`Sort ${sortOrder === "newest" ? "oldest" : "newest"} first`}
                title={`Sort ${sortOrder === "newest" ? "oldest" : "newest"} first`}
                aria-pressed={sortOrder === "oldest"}
                disabled={isLoading}
                onClick={() => setSortOrder((current) => current === "newest" ? "oldest" : "newest")}
              >
                {isLoading
                  ? <LoaderCircleIcon className="animate-spin" />
                  : sortOrder === "newest" ? <ArrowDownWideNarrowIcon /> : <ArrowUpWideNarrowIcon />}
              </Button>
            </div>
          </div>
        )}

        {error && <p role="status" className="pt-3 text-sm text-destructive">{payload ? "Refresh failed; showing the last loaded articles." : error}</p>}
        {showInitialSkeleton ? (
          <div className={loadingListClass} aria-label="Loading news" aria-busy="true">
            {Array.from({ length: 2 }, (_, index) => (
              <article key={index} className="flex min-w-0 flex-col gap-2 py-4" aria-hidden="true">
                <div className="mb-1 flex items-center gap-3">
                  <Skeleton className="h-5 w-20 rounded-full" />
                  <Skeleton className="h-4 w-28" />
                </div>
                <div className="space-y-2">
                  <Skeleton className="h-5 w-4/5" />
                  <Skeleton className="h-5 w-3/5" />
                  <Skeleton className="h-4 w-full" />
                  <Skeleton className="h-4 w-2/3" />
                </div>
                <div className="flex items-center gap-3 pt-1">
                  <Skeleton className="size-6 rounded-full" />
                  <Skeleton className="h-4 w-24" />
                  <Skeleton className="h-4 w-16" />
                  <Skeleton className="ms-auto h-4 w-28" />
                </div>
              </article>
            ))}
          </div>
        ) : visibleArticles.length ? (
          <div className={articleListClass} aria-label="News articles">
            {visibleArticles.map((article) => <NewsArticleRow key={article.id} article={article} compact />)}
          </div>
        ) : (
          <p className="py-12 text-center text-sm text-muted-foreground">No articles found for this selection.</p>
        )}

        {(articles.length > visibleCount || visibleCount > pageSize) && (
          <div className="flex items-center justify-center gap-2 border-t pt-4">
            {articles.length > visibleCount && (
              <Button variant="outline" onClick={() => setVisibleCount((count) => count + pageSize)}>Load More Articles</Button>
            )}
            {visibleCount > pageSize && (
              <Button variant="ghost" size="icon" aria-label="Collapse article list" title="Show fewer articles" onClick={() => setVisibleCount(pageSize)}>
                <ChevronUpIcon />
              </Button>
            )}
          </div>
        )}
      </Card>

      {!embedded && <aside className="min-h-0 md:sticky md:top-14 md:h-[calc(100dvh-7.5rem)]">
        <Card className="h-full min-h-0 gap-4 p-4">
          <div className="grid grid-cols-2 gap-2">
            <div className="rounded-lg bg-muted/60 p-3">
              <p className="text-xs text-muted-foreground">Articles</p>
              {showInitialSkeleton ? <Skeleton className="mt-2 h-7 w-14" /> : <p className="mt-1 font-mono text-xl tabular-nums">{payload?.articles.length ?? "—"}</p>}
            </div>
            <div className="rounded-lg bg-muted/60 p-3">
              <p className="text-xs text-muted-foreground">Keywords</p>
              {showInitialSkeleton ? <Skeleton className="mt-2 h-7 w-10" /> : <p className="mt-1 font-mono text-xl tabular-nums">{payload?.keywords.length ?? "—"}</p>}
            </div>
          </div>
          <div className="flex min-h-0 flex-1 flex-col border-t pt-3">
            <PanelScrollArea className="-me-4 flex-1 space-y-4 pe-4">
              {showInitialSkeleton ? (
                <div className="space-y-5" aria-label="Loading keywords" aria-busy="true">
                  {Array.from({ length: 3 }, (_, groupIndex) => (
                    <section key={groupIndex} aria-hidden="true">
                      <Skeleton className="mb-2 h-4 w-24" />
                      <div className="flex flex-wrap gap-2">
                        <Skeleton className="h-9 w-40 rounded-md" />
                        <Skeleton className="h-9 w-32 rounded-md" />
                        {groupIndex === 0 && <Skeleton className="h-9 w-36 rounded-md" />}
                      </div>
                    </section>
                  ))}
                </div>
              ) : keywordGroups.map(([group, items], index) => (
                <section key={group}>
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <h3 className="text-sm font-medium text-muted-foreground">{group}</h3>
                    {selectedKeyword && index === 0 && (
                      <Button type="button" variant="ghost" size="icon-sm" className="size-7" onClick={() => { setSelectedKeyword(""); setVisibleCount(pageSize) }} aria-label="Clear keyword filter" title="Clear keyword filter">
                        <FilterXIcon />
                      </Button>
                    )}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {items.map((item) => {
                      const active = selectedKeyword === item.keyword
                      return (
                        <button key={`${item.category}-${item.keyword}-${item.region}`} type="button" onClick={() => { setSelectedKeyword(active ? "" : item.keyword); setVisibleCount(pageSize) }} aria-pressed={active} title={item.keyword} className={`max-w-full truncate rounded-md border px-3 py-1.5 text-left text-sm transition-colors hover:bg-accent hover:text-accent-foreground ${active ? "border-primary bg-accent text-accent-foreground" : "border-input bg-transparent"}`}>
                          {formatKeywordLabel(item.keyword)}
                        </button>
                      )
                    })}
                  </div>
                </section>
              ))}
              {!visibleKeywords.length && !loading && <p className="px-2 py-3 text-xs text-muted-foreground">No active keywords for this category.</p>}
            </PanelScrollArea>
          </div>
        </Card>
      </aside>}
    </div>
  )
}

function isPublishedToday(value: string | null) {
  if (!value) return false
  const publishedAt = new Date(value)
  if (Number.isNaN(publishedAt.getTime())) return false
  const today = new Date()
  return publishedAt.getFullYear() === today.getFullYear()
    && publishedAt.getMonth() === today.getMonth()
    && publishedAt.getDate() === today.getDate()
}

function getLocalTodayKey() {
  const today = new Date()
  return `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`
}

function NewsArticleRow({ article, compact = false }: { article: NewsArticle; compact?: boolean }) {
  const publisherIcon = faviconUrl(article)
  const publishedTime = article.publishedAt ? new Date(article.publishedAt) : null
  const validTime = publishedTime && !Number.isNaN(publishedTime.getTime())
  const absoluteTime = validTime
    ? getDateTimeFormatter(undefined, { dateStyle: "medium", timeStyle: "short" }).format(publishedTime)
    : "Publication time unavailable"

  return (
    <article className={`flex min-w-0 flex-col ${compact ? "gap-2 py-4" : "gap-3 py-5 sm:py-6"}`}>
      <div className="min-w-0">
        <div className={`${compact ? "mb-3" : "mb-5"} flex flex-wrap items-center gap-3`}>
          <Badge variant="secondary" className="font-normal">{article.category}</Badge>
          <time className="text-sm text-muted-foreground" dateTime={article.publishedAt ?? undefined} title={absoluteTime}>
            {absoluteTime}
          </time>
        </div>
        <h2 className="max-w-5xl text-lg font-semibold leading-tight tracking-tight">
          <a href={article.link} target="_blank" rel="noreferrer" className="hover:text-foreground/80">{article.title}</a>
        </h2>
        {article.description && <p className="mt-2 line-clamp-2 max-w-4xl text-sm leading-relaxed text-muted-foreground">{article.description}</p>}
      </div>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
        <span className="inline-flex items-center gap-3 text-sm font-medium">
          <img src={publisherIcon} alt="" loading="lazy" className={`${compact ? "size-6" : "size-8.5"} rounded-full bg-muted object-contain`} />
          <span>{article.publisher}</span>
        </span>
        <span className="inline-flex items-center gap-2 text-sm text-muted-foreground">
          <Clock3Icon className="size-4" aria-hidden="true" />
          <time dateTime={article.publishedAt ?? undefined} title={absoluteTime}>{validTime ? formatRelativeTime(article.publishedAt!) : "Time unavailable"}</time>
        </span>
        <a href={article.link} target="_blank" rel="noreferrer" className="ms-auto inline-flex items-center gap-3 py-1 text-sm font-medium hover:text-muted-foreground">
          Continue Reading <ArrowRightIcon className="size-4" aria-hidden="true" />
        </a>
      </div>
    </article>
  )
}

function LiveRelativeTime({ value }: { value: string }) {
  const [now, setNow] = useState(() => Date.now())

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1_000)
    return () => window.clearInterval(timer)
  }, [])

  return <span aria-live="polite">{formatCompactRelativeTime(value, now)}</span>
}

function formatCompactRelativeTime(value: string, now: number) {
  const timestamp = Date.parse(value)
  if (!Number.isFinite(timestamp)) return ""
  const age = Math.abs(Math.round((timestamp - now) / 1000))
  if (age < 60) return `${age}s ago`
  if (age < 3_600) return `${Math.floor(age / 60)}m ago`
  if (age < 86_400) return `${Math.floor(age / 3_600)}h ago`
  if (age < 604_800) return `${Math.floor(age / 86_400)}d ago`
  if (age < 2_592_000) return `${Math.floor(age / 604_800)}w ago`
  if (age < 31_536_000) return `${Math.floor(age / 2_592_000)}mo ago`
  return `${Math.floor(age / 31_536_000)}y ago`
}

function faviconUrl(article: NewsArticle) {
  let domain = article.publisherUrl
  try {
    domain = new URL(article.publisherUrl || article.link).hostname
  } catch {
    domain = article.publisher
  }
  return `https://www.google.com/s2/favicons?domain=${encodeURIComponent(domain)}&sz=64`
}

function mergeArticles(existing: NewsArticle[], incoming: NewsArticle[]) {
  const remaining = new Map(incoming.map((article) => [article.id, article]))
  const result = existing.map((article) => {
    const refreshed = remaining.get(article.id)
    if (!refreshed) return article
    remaining.delete(article.id)
    return refreshed
  })
  return [...result, ...remaining.values()]
}

function openNewsCache(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      reject(new Error("IndexedDB is unavailable."))
      return
    }

    const request = indexedDB.open(NEWS_CACHE_DB, 1)
    request.onupgradeneeded = () => {
      const database = request.result
      if (!database.objectStoreNames.contains(NEWS_CACHE_STORE)) {
        database.createObjectStore(NEWS_CACHE_STORE, { keyPath: "key" })
      }
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error ?? new Error("Could not open the news cache."))
    request.onblocked = () => reject(new Error("News cache upgrade was blocked."))
  })
}

async function readNewsFeedCache(): Promise<{ payload: NewsPayload; cachedAt: number } | null> {
  const database = await openNewsCache()
  try {
    const record = await new Promise<CachedNewsPayload | undefined>((resolve, reject) => {
      const request = database.transaction(NEWS_CACHE_STORE, "readonly")
        .objectStore(NEWS_CACHE_STORE)
        .get(NEWS_CACHE_KEY)
      request.onsuccess = () => resolve(request.result as CachedNewsPayload | undefined)
      request.onerror = () => reject(request.error ?? new Error("Could not read the news cache."))
    })

    if (!record || !isNewsPayload(record.payload) || !Number.isFinite(record.cachedAt)) return null
    const age = Date.now() - record.cachedAt
    return age >= 0 && age < NEWS_CACHE_TTL
      ? { payload: { ...record.payload, articles: record.payload.articles.filter((article) => isAllowedNewsPublisher(article.publisher)) }, cachedAt: record.cachedAt }
      : null
  } finally {
    database.close()
  }
}

async function writeNewsFeedCache(payload: NewsPayload): Promise<void> {
  const database = await openNewsCache()
  try {
    await new Promise<void>((resolve, reject) => {
      const transaction = database.transaction(NEWS_CACHE_STORE, "readwrite")
      transaction.objectStore(NEWS_CACHE_STORE).put({
        key: NEWS_CACHE_KEY,
        cachedAt: Date.now(),
        payload,
      } satisfies CachedNewsPayload)
      transaction.oncomplete = () => resolve()
      transaction.onerror = () => reject(transaction.error ?? new Error("Could not write the news cache."))
      transaction.onabort = () => reject(transaction.error ?? new Error("News cache write was aborted."))
    })
  } finally {
    database.close()
  }
}

function isNewsPayload(value: unknown): value is NewsPayload {
  if (!value || typeof value !== "object") return false
  const candidate = value as Partial<NewsPayload>
  return Array.isArray(candidate.categories)
    && Array.isArray(candidate.keywords)
    && Array.isArray(candidate.articles)
    && typeof candidate.refreshedAt === "string"
}

function formatKeywordLabel(keyword: string) {
  const alternatives = keyword.split(/\s+OR\s+/i)
  const first = alternatives[0]?.trim().replace(/^['"]|['"]$/g, "") ?? keyword
  return alternatives.length > 1 ? `${first} ...` : first.replaceAll('"', "")
}

function formatRelativeTime(value: string, now = Date.now()) {
  const timestamp = Date.parse(value)
  if (!Number.isFinite(timestamp)) return ""
  const seconds = Math.round((timestamp - now) / 1000)
  const units: Array<[Intl.RelativeTimeFormatUnit, number]> = [["year", 31_536_000], ["month", 2_592_000], ["week", 604_800], ["day", 86_400], ["hour", 3_600], ["minute", 60]]
  const formatter = new Intl.RelativeTimeFormat(undefined, { numeric: "auto" })
  for (const [unit, divisor] of units) {
    if (Math.abs(seconds) >= divisor) return formatter.format(Math.round(seconds / divisor), unit)
  }
  return formatter.format(seconds, "second")
}
