"use client"

import {
  ArrowDownIcon,
  ArrowUpIcon,
  ArrowLeftIcon,
  ExternalLinkIcon,
  EyeIcon,
  LoaderCircleIcon,
  RefreshCwIcon,
  SearchIcon,
  XIcon,
} from "lucide-react"
import { motion, useSpring, useTransform, type MotionValue } from "motion/react"
import { useCallback, useEffect, useMemo, useRef, useState } from "react"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty"
import { Input } from "@/components/ui/input"
import { getDateTimeFormatter } from "@/lib/intl-formatters"
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Skeleton } from "@/components/ui/skeleton"
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { TradingViewCompanyHoverCard } from "@/components/tradingview/tradingview-company-hover-card"
import secForms from "../../app/(shell)/sec/sec-forms.json"

import { readSecCache, SEC_CACHE_TTL, writeSecCache } from "./data"
import { SecFilingArticle } from "./sec-filing-article"
import { StockSnapshotAction, StockSnapshotSheet, type StockSnapshotTarget } from "./stock-snapshot-sheet"
import { useStockSnapshots } from "./use-stock-snapshots"
import type { SecFiling, SecFilingsPayload } from "./types"
import { DataTablePagination } from "@/kit/data-table/pagination"

const MotionTabsList = motion.create(TabsList)
const MotionTabsTrigger = motion.create(TabsTrigger)
const MotionFormTabsTrigger = motion.create(TabsTrigger)
const secFormGroups: { group: string; forms: {
  label: string
  query: string
  tooltip: string
  items?: Record<string, string | undefined>
}[] }[] = secForms
const allSecForms = secFormGroups.flatMap((group) => group.forms)
const secCategoryOptions = secFormGroups.map((group) => ({ label: group.group, value: group.group }))

function SecItemFilterTrigger({
  value,
  displayValue = value,
  title,
  count,
  index,
  width,
  progress,
}: {
  value: string
  displayValue?: string
  title: string
  count: number
  index: number
  width: number
  progress: MotionValue<number>
}) {
  const compactColumns = Math.max(1, Math.floor((width - 12) / 48))
  const expandedColumns = Math.min(4, Math.max(1, Math.floor((width - 12) / 205)))
  const compactCellWidth = (width - 12) / compactColumns
  const expandedCellWidth = (width - 12) / expandedColumns
  const x = useTransform(progress, (p) => {
    const compactX = 6 + (index % compactColumns) * compactCellWidth
    const expandedX = 6 + (index % expandedColumns) * expandedCellWidth
    return compactX + (expandedX - compactX) * p
  })
  const y = useTransform(progress, (p) => {
    const compactY = 6 + Math.floor(index / compactColumns) * 36
    const expandedY = 6 + Math.floor(index / expandedColumns) * 36
    return compactY + (expandedY - compactY) * p
  })
  const tileWidth = useTransform(progress, (p) => Math.max(44, compactCellWidth + (expandedCellWidth - compactCellWidth) * p - 3))
  const titleOpacity = useTransform(progress, (p) => Math.max(0, Math.min(1, (p - 0.42) / 0.58)))
  const titleX = useTransform(progress, (p) => -8 * (1 - Math.max(0, Math.min(1, p))))

  return (
    <MotionTabsTrigger
      value={value}
      aria-label={`${displayValue} ${count} ${title}`}
      layout={false}
      className="absolute left-0 top-0 h-8 justify-start gap-0 overflow-hidden rounded-md px-0 text-start transition-colors"
      style={{ x, y, width: tileWidth }}
    >
      <span className="w-11.5 shrink-0 text-center text-xs tabular-nums">{displayValue}</span>
      <motion.span
        style={{ opacity: titleOpacity, x: titleX }}
        className="flex min-w-0 flex-1 items-center gap-1 overflow-hidden pe-1"
      >
        <span className="shrink-0 rounded-sm bg-foreground/10 px-1 text-[10px] leading-4 tabular-nums text-muted-foreground">
          {count}
        </span>
        <span className="min-w-0 flex-1 truncate text-start text-[11px]">{title}</span>
      </motion.span>
    </MotionTabsTrigger>
  )
}

type PreviewTarget = { filing: SecFiling; item?: string }
type FilingSortDirection = "asc" | "desc"

function SortableFilingHead({ direction, onSort }: { direction: FilingSortDirection; onSort: () => void }) {
  const Icon = direction === "asc" ? ArrowUpIcon : ArrowDownIcon
  return (
    <TableHead aria-sort={direction === "asc" ? "ascending" : "descending"}>
      <button type="button" onClick={onSort} className="inline-flex items-center gap-1.5 hover:text-foreground">
        Time (ET)<Icon className="size-3.5 text-muted-foreground" aria-hidden="true" />
      </button>
    </TableHead>
  )
}

function SecFilingsTableSkeleton() {
  return (
    <Table aria-label="Loading SEC filings">
      <TableHeader>
        <TableRow>
          <TableHead><Skeleton className="h-4 w-24" /></TableHead>
          <TableHead><Skeleton className="h-4 w-12" /></TableHead>
          <TableHead><Skeleton className="h-4 w-24" /></TableHead>
          <TableHead><Skeleton className="h-4 w-12" /></TableHead>
          <TableHead className="text-end"><Skeleton className="ms-auto h-4 w-12" /></TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {Array.from({ length: 100 }, (_, index) => (
          <TableRow key={index} className="h-11">
            <TableCell><Skeleton className="h-4 w-28" /></TableCell>
            <TableCell><Skeleton className="h-4 w-12" /></TableCell>
            <TableCell><Skeleton className="h-4 w-40 max-w-full" /></TableCell>
            <TableCell><Skeleton className="h-4 w-14" /></TableCell>
            <TableCell>
              <div className="flex justify-end gap-1">
                <Skeleton className="size-7 rounded-md" />
                <Skeleton className="size-7 rounded-md" />
              </div>
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  )
}

export function SecFilingsPage() {
  const [selectedCategory, setSelectedCategory] = useState(secFormGroups[0]?.group ?? "")
  const [selectedQuery, setSelectedQuery] = useState("all")
  const [selectedItem, setSelectedItem] = useState("all")
  const itemFilterProgress = useSpring(0, { stiffness: 230, damping: 23, mass: 1 })
  const [itemFilterWidth, setItemFilterWidth] = useState(0)
  const itemFilterListRef = useRef<HTMLDivElement | null>(null)
  const [tickerQuery, setTickerQuery] = useState("")
  const [tickerFormFilter, setTickerFormFilter] = useState("all")
  const [filingSort, setFilingSort] = useState<FilingSortDirection>("desc")
  const [filingPage, setFilingPage] = useState(1)
  const [filingPageSize, setFilingPageSize] = useState(100)
  const [tickerSearchFilings, setTickerSearchFilings] = useState<SecFiling[]>([])
  const [tickerSearchLoading, setTickerSearchLoading] = useState(false)
  const [tickerSearchError, setTickerSearchError] = useState("")
  const [tickerSearchRetry, setTickerSearchRetry] = useState(0)
  const [filings, setFilings] = useState<SecFiling[]>([])
  const [categoryRefresh, refreshCategory] = useState(0)
  const handledCategoryRefresh = useRef(0)
  const [formCounts, setFormCounts] = useState<Partial<Record<string, number>>>({})
  const [cachedAt, setCachedAt] = useState(0)
  const [tickerFetchedAt, setTickerFetchedAt] = useState(0)
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [error, setError] = useState("")
  const [preview, setPreview] = useState<PreviewTarget | null>(null)
  const [stockSnapshotTarget, setStockSnapshotTarget] = useState<StockSnapshotTarget | null>(null)
  const { snapshots, loadingByTicker, errorsByTicker, fetchSnapshots, enrichFilings } = useStockSnapshots()
  const [filingDocument, setFilingDocument] = useState<{ html: string; source: string } | null>(null)
  const [documentLoading, setDocumentLoading] = useState(false)
  const [documentError, setDocumentError] = useState("")
  const [activeItem, setActiveItem] = useState("")
  const requestRef = useRef(new Map<string, Promise<void>>())
  const lastAttemptAt = useRef(new Map<string, number>())
  const selectedQueryRef = useRef(selectedQuery)
  const documentRequestId = useRef(0)

  useEffect(() => {
    const ticker = tickerQuery.trim().toUpperCase()
    if (!ticker) {
      setTickerSearchFilings([])
      setTickerSearchLoading(false)
      setTickerSearchError("")
      return
    }

    let alive = true
    const controller = new AbortController()
    setTickerSearchFilings([])
    setTickerSearchError("")
    setTickerFetchedAt(0)
    setTickerSearchLoading(true)
    const timer = window.setTimeout(() => {
      void (async () => {
        try {
          const response = await fetch("/api/sec?ticker=" + encodeURIComponent(ticker), { cache: "no-store", signal: controller.signal })
          const payload = await response.json() as SecFilingsPayload | { error?: string }
          if (!response.ok || !("filings" in payload) || !Array.isArray(payload.filings)) {
            throw new Error("error" in payload && payload.error ? payload.error : "Could not load this company’s SEC filings.")
          }
          if (alive) {
            setTickerSearchFilings(payload.filings)
            setTickerFetchedAt(payload.fetchedAt)
          }
        } catch (cause) {
          if (alive && !controller.signal.aborted) {
            setTickerSearchError(cause instanceof Error ? cause.message : "Could not load this company’s SEC filings.")
          }
        } finally {
          if (alive) setTickerSearchLoading(false)
        }
      })()
    }, 400)

    return () => {
      alive = false
      window.clearTimeout(timer)
      controller.abort()
    }
  }, [tickerQuery, tickerSearchRetry])

  const selectedForm = allSecForms.find((form) => form.query === selectedQuery) ?? allSecForms[0]!
  const showAllCategoryForms = selectedQuery === "all"
  const selectedCategoryGroup = secFormGroups.find((group) => group.group === selectedCategory) ?? secFormGroups[0]!
  const categoryFormCodes = useMemo(
    () => selectedCategoryGroup.forms.flatMap((form) => form.label.split(" / ").map(normalizedForm)),
    [selectedCategoryGroup],
  )
  const allFormsCount = tickerQuery.trim()
    ? tickerSearchFilings.length
    : filings.filter((filing) => categoryFormCodes.includes(normalizedForm(filing.form))).length
  const displayedFormCounts = useMemo(
    () => tickerQuery.trim() ? countsByQuery(tickerSearchFilings) : formCounts,
    [formCounts, tickerQuery, tickerSearchFilings],
  )
  const groupForms = useMemo(() => selectedForm.label.split(" / ").map(normalizedForm), [selectedForm])
  const itemOptions = Object.entries(showAllCategoryForms ? {} : selectedForm.items ?? {}).filter(
    (entry): entry is [string, string] => typeof entry[1] === "string",
  )
  const itemCount = itemOptions.length + 1
  const itemPanelHeight = useTransform(itemFilterProgress, (p) => {
    if (!itemFilterWidth) return 0
    const compactColumns = Math.max(1, Math.floor((itemFilterWidth - 12) / 48))
    const expandedColumns = Math.min(4, Math.max(1, Math.floor((itemFilterWidth - 12) / 205)))
    const compactHeight = Math.ceil(itemCount / compactColumns) * 36 + 12
    const expandedHeight = Math.ceil(itemCount / expandedColumns) * 36 + 12
    return Math.max(compactHeight, compactHeight + (expandedHeight - compactHeight) * p)
  })
  const itemCounts = useMemo(() => {
    const counts = new Map<string, number>(itemOptions.map(([item]) => [item.toUpperCase(), 0]))
    const sourceFilings = tickerQuery.trim() ? tickerSearchFilings : filings
    const countableFilings = sourceFilings.filter((filing) => groupForms.includes(normalizedForm(filing.form)))

    for (const filing of countableFilings) {
      for (const item of counts.keys()) {
        if (filing.items.some((filingItem) => filingItem.toUpperCase() === item)) {
          counts.set(item, (counts.get(item) ?? 0) + 1)
        }
      }
    }

    return { all: countableFilings.length, items: counts }
  }, [filings, groupForms, itemOptions, tickerQuery, tickerSearchFilings])
  useEffect(() => {
    const list = itemFilterListRef.current
    if (!list || !itemOptions.length) return
    const updateWidth = () => setItemFilterWidth(list.clientWidth)
    updateWidth()
    const observer = new ResizeObserver(updateWidth)
    observer.observe(list)
    return () => observer.disconnect()
  }, [selectedQuery, itemOptions.length])
  const activeQuery = selectedQuery
  const tickerFormTypes = useMemo(
    () => [...new Set(tickerSearchFilings.map((filing) => filing.form))].sort((a, b) => a.localeCompare(b, undefined, { numeric: true })),
    [tickerSearchFilings],
  )

  const visibleFilings = useMemo(() => {
    const sourceFilings = tickerQuery.trim() ? tickerSearchFilings : filings
    const activeFormCodes = showAllCategoryForms ? categoryFormCodes : groupForms
    const matchingFilings = tickerQuery.trim()
      ? tickerFormFilter === "all" ? sourceFilings : sourceFilings.filter((filing) => filing.form === tickerFormFilter)
      : sourceFilings.filter((filing) =>
        activeFormCodes.includes(normalizedForm(filing.form))
        && (selectedItem === "all" || filing.items.some((item) => item.toUpperCase() === selectedItem.toUpperCase()))
      )
    return matchingFilings
  }, [categoryFormCodes, filings, groupForms, selectedItem, showAllCategoryForms, tickerFormFilter, tickerQuery, tickerSearchFilings])
  const sortedFilings = useMemo(() => [...visibleFilings].sort((a, b) => {
    const result = Date.parse(a.acceptanceTime) - Date.parse(b.acceptanceTime)
    return filingSort === "asc" ? result : -result
  }), [filingSort, visibleFilings])
  const filingPageCount = Math.max(1, Math.ceil(sortedFilings.length / filingPageSize))
  const currentFilingPage = Math.min(filingPage, filingPageCount)
  const pagedFilings = sortedFilings.slice((currentFilingPage - 1) * filingPageSize, currentFilingPage * filingPageSize)

  const changeFilingSort = () => setFilingSort((current) => current === "asc" ? "desc" : "asc")

  useEffect(() => {
    setFilingPage(1)
  }, [filingPageSize, filingSort, selectedCategory, selectedItem, selectedQuery, tickerFormFilter, tickerQuery])

  useEffect(() => setTickerFormFilter("all"), [tickerQuery])

  const fetchFilings = useCallback(async (bypassCache = false, query = "") => {
    const cacheKey = query.toUpperCase()
    const pending = requestRef.current.get(cacheKey)
    if (pending) return pending
    lastAttemptAt.current.set(cacheKey, Date.now())
    setRefreshing(true)
    setError("")
    const request = (async () => {
      try {
        const params = new URLSearchParams()
        if (query) params.set("query", query)
        if (bypassCache) params.set("refresh", "1")
        const response = await fetch("/api/sec" + (params.size ? "?" + params.toString() : ""), { cache: "no-store" })
        const payload = await response.json() as SecFilingsPayload | { error?: string }
        if (!response.ok || !("filings" in payload) || !Array.isArray(payload.filings)) {
          throw new Error("error" in payload && payload.error ? payload.error : "Could not load SEC filings.")
        }
        enrichFilings(payload.filings)
        if (selectedQueryRef.current.toUpperCase() === cacheKey) {
          setFilings(payload.filings)
          setFormCounts((current) => ({ ...current, [cacheKey]: payload.filings.length }))
          setCachedAt(payload.fetchedAt)
        }
        await writeSecCache(payload, cacheKey).catch(() => undefined)
      } catch (cause) {
        const message = cause instanceof Error ? cause.message : "Could not load SEC filings."
        if (selectedQueryRef.current.toUpperCase() === cacheKey) setError(message)
      } finally {
        if (selectedQueryRef.current.toUpperCase() === cacheKey) {
          setLoading(false)
          setRefreshing(false)
        }
        requestRef.current.delete(cacheKey)
      }
    })()
    requestRef.current.set(cacheKey, request)
    return request
  }, [enrichFilings])

  useEffect(() => {
    let alive = true
    if (activeQuery === "all") return
    void (async () => {
      try {
        const record = await readSecCache(activeQuery)
        if (!alive) return
        if (record) {
          setFilings(record.filings)
          setFormCounts((current) => ({ ...current, [activeQuery.toUpperCase()]: record.filings.length }))
          setCachedAt(record.cachedAt)
          setLoading(false)
        }
        if (!record || Date.now() - record.cachedAt >= SEC_CACHE_TTL) {
          await fetchFilings(false, activeQuery)
        }
      } catch {
        if (!alive) return
        await fetchFilings(false, activeQuery)
      }
    })()
    return () => { alive = false }
  }, [activeQuery, fetchFilings])

  useEffect(() => {
    if (activeQuery === "all") return
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible" && Date.now() - Math.max(cachedAt, lastAttemptAt.current.get(activeQuery.toUpperCase()) ?? 0) >= SEC_CACHE_TTL) {
        void fetchFilings(false, activeQuery)
      }
    }, 30_000)
    const onVisibility = () => {
      if (document.visibilityState === "visible" && Date.now() - Math.max(cachedAt, lastAttemptAt.current.get(activeQuery.toUpperCase()) ?? 0) >= SEC_CACHE_TTL) {
        void fetchFilings(false, activeQuery)
      }
    }
    document.addEventListener("visibilitychange", onVisibility)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener("visibilitychange", onVisibility)
    }
  }, [activeQuery, cachedAt, fetchFilings])

  const openPreview = useCallback((filing: SecFiling, item?: string) => {
    const requestId = ++documentRequestId.current
    setPreview({ filing, item })
    setFilingDocument(null)
    setDocumentError("")
    setDocumentLoading(true)
    setActiveItem(item ?? "")
    void (async () => {
      try {
        const params = new URLSearchParams({ cik: filing.filingCik, accession: filing.accessionNumber })
        const response = await fetch("/api/sec/document?" + params, { cache: "no-store" })
        const payload = await response.json() as { html?: string; source?: string; error?: string }
        if (!response.ok || typeof payload.html !== "string" || typeof payload.source !== "string") throw new Error(payload.error ?? "Could not load the filing document.")
        if (documentRequestId.current === requestId) setFilingDocument({ html: payload.html, source: payload.source })
      } catch (cause) {
        if (documentRequestId.current === requestId) {
          setDocumentError(cause instanceof Error ? cause.message : "Could not load the filing document.")
        }
      } finally {
        if (documentRequestId.current === requestId) setDocumentLoading(false)
      }
    })()
  }, [])

  useEffect(() => {
    if (!showAllCategoryForms) return
    const controller = new AbortController()
    const { signal } = controller
    const forceRefresh = handledCategoryRefresh.current !== categoryRefresh
    handledCategoryRefresh.current = categoryRefresh
    setError("")
    setRefreshing(false)
    setLoading(true)
    const resultsByQuery = new Map<string, SecFiling[] | null>()
    const publishPartialResults = () => {
      if (signal.aborted || selectedQueryRef.current !== "all") return
      const rows = [...resultsByQuery.values()].flatMap((formRows) => formRows ?? [])
      const merged = [...new Map(rows.map((filing) => [filing.accessionNumber, filing])).values()]
      merged.sort((a, b) => b.acceptanceTime.localeCompare(a.acceptanceTime))
      setFilings(merged)
      setFormCounts((current) => ({
        ...current,
        ...Object.fromEntries([...resultsByQuery].map(([query, formRows]) => [query, formRows?.length])),
      }))
    }
    void Promise.all(selectedCategoryGroup.forms.map(async (form) => {
      const cached = await readSecCache(form.query).catch(() => null)
      let rows: SecFiling[] | null
      try {
        if (signal.aborted) rows = null
        else if (!forceRefresh && cached && Date.now() - cached.cachedAt < SEC_CACHE_TTL) rows = cached.filings
        else {
          const params = new URLSearchParams({ query: form.query })
          if (forceRefresh) params.set("refresh", "1")
          const response = await fetch("/api/sec?" + params, { cache: "no-store", signal })
          if (!response.ok) throw new Error()
          const payload = await response.json() as SecFilingsPayload
          if (!Array.isArray(payload.filings)) throw new Error()
          rows = payload.filings
          enrichFilings(rows)
          await writeSecCache(payload, form.query).catch(() => undefined)
        }
      } catch {
        rows = cached?.filings ?? null
      }
      resultsByQuery.set(form.query, rows)
      publishPartialResults()
      return { form, rows }
    })).then((results) => {
      if (signal.aborted || selectedQueryRef.current !== "all") return
      if (results.some(({ rows }) => !rows)) setError("Some filing forms could not be loaded.")
      setCachedAt(Date.now())
      setLoading(false)
    })
    return () => controller.abort()
  }, [showAllCategoryForms, selectedCategoryGroup, categoryRefresh, enrichFilings])

  function changeQuery(query: string) {
    if (query === selectedQueryRef.current) return
    selectedQueryRef.current = query
    setSelectedQuery(query)
    setLoading(true)
    setError("")
    setRefreshing(false)
    setSelectedItem("all")
    itemFilterProgress.set(0)
  }

  function changeCategory(group: string) {
    setSelectedCategory(group)
    if (selectedQueryRef.current !== "all") changeQuery("all")
    else {
      setSelectedItem("all")
      itemFilterProgress.set(0)
    }
  }

  function changeItem(item: string) {
    setSelectedItem(item)
    itemFilterProgress.set(0)
  }

  const canNavigateItems = Boolean(preview?.filing.items.length)
  const currentError = tickerQuery.trim() ? tickerSearchError : error
  const currentLoading = tickerQuery.trim() ? tickerSearchLoading : loading
  const displayedFilingsCount = tickerQuery.trim() ? tickerSearchFilings.length : filings.length
  const lastFetchedAt = tickerQuery.trim() ? tickerFetchedAt : cachedAt
  const refreshDisabled = currentLoading || (!tickerQuery.trim() && refreshing)
  const retryCurrentSearch = () => {
    if (tickerQuery.trim()) setTickerSearchRetry((attempt) => attempt + 1)
    else if (showAllCategoryForms) refreshCategory((attempt) => attempt + 1)
    else void fetchFilings(true, activeQuery)
  }
  return (
    <div className="flex min-w-0 flex-1 flex-col gap-4">
      <Card className="min-w-0">
        <CardHeader className="gap-4 border-b pb-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
            <div className="flex shrink-0 items-center gap-2">
              {tickerQuery.trim() && (
                <Button variant="ghost" size="icon-sm" onClick={() => setTickerQuery("")} aria-label="Back to SEC filings">
                  <ArrowLeftIcon />
                </Button>
              )}
              <CardTitle>SEC Filing</CardTitle>
            </div>
            <div className="relative my-1 min-w-0 flex-1 sm:mx-2">
              <SearchIcon className="pointer-events-none absolute inset-s-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
              <Input value={tickerQuery} onChange={(event) => setTickerQuery(event.target.value.toUpperCase())} placeholder="Search ticker…" aria-label="Search by ticker" className="h-10 rounded-full ps-9 pe-10" />
              {tickerQuery && (
                <Button variant="ghost" size="icon-sm" onClick={() => setTickerQuery("")} className="absolute inset-e-1 top-1/2 -translate-y-1/2" aria-label="Clear ticker search">
                  <XIcon />
                </Button>
              )}
            </div>
            <div className="flex items-center gap-2 text-xs text-muted-foreground">
              <Button variant="outline" size="icon-sm" onClick={retryCurrentSearch} disabled={refreshDisabled} aria-label={currentLoading ? "Loading filings" : refreshing ? "Refreshing filings" : "Refresh filings"} title={currentLoading ? "Loading filings" : refreshing ? "Refreshing filings" : "Refresh filings"}>
                <RefreshCwIcon className={currentLoading || refreshing ? "animate-spin" : undefined} />
              </Button>
              {lastFetchedAt > 0 && <span aria-live="polite"><LiveRelativeTime value={lastFetchedAt} /></span>}
            </div>
          </div>
          {!tickerQuery.trim() && <Tabs value={selectedQuery} onValueChange={changeQuery} className="min-w-0">
            <TabsList variant="default" className="h-auto! w-full flex flex-wrap items-center justify-start gap-1 bg-transparent">
              <Select
                items={secCategoryOptions}
                value={selectedCategory}
                onValueChange={(value) => { if (value) changeCategory(value) }}
              >
                <SelectTrigger className="me-2 w-60 shrink-0 whitespace-nowrap bg-transparent hover:bg-transparent dark:bg-transparent dark:hover:bg-transparent" aria-label="Filter filing categories">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent alignItemWithTrigger={false}>
                  <SelectGroup>
                    {secCategoryOptions.map((option) => (
                      <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>
                    ))}
                  </SelectGroup>
                </SelectContent>
              </Select>
              <MotionFormTabsTrigger layout value="all" className="h-9 flex-none gap-1.5 px-3">
                All <span className="rounded-sm bg-foreground/10 px-1 text-[10px] leading-4 tabular-nums text-muted-foreground">{allFormsCount}</span>
              </MotionFormTabsTrigger>
              {selectedCategoryGroup.forms.map((form) => (
                <Tooltip key={form.query}>
                  <TooltipTrigger render={<MotionFormTabsTrigger layout value={form.query} className="h-9 flex-none gap-1.5 px-3" />}>
                    <span>{form.query}</span>
                    <span className="rounded-sm bg-foreground/10 px-1 text-[10px] leading-4 tabular-nums text-muted-foreground">{displayedFormCounts[form.query] ?? "—"}</span>
                  </TooltipTrigger>
                  <TooltipContent>{form.label} — {form.tooltip}</TooltipContent>
                </Tooltip>
              ))}
            </TabsList>
          </Tabs>}
          {tickerQuery.trim() && (
            <Tabs value={tickerFormFilter} onValueChange={setTickerFormFilter} className="min-w-0">
              <TabsList variant="default" className="h-auto! w-full flex flex-wrap items-center justify-start gap-1 bg-transparent">
                <TabsTrigger value="all" className="h-9 flex-none gap-1.5 px-3">All <span className="rounded-sm bg-foreground/10 px-1 text-[10px] leading-4 text-muted-foreground">{tickerSearchFilings.length}</span></TabsTrigger>
                {tickerFormTypes.map((form) => (
                  <TabsTrigger key={form} value={form} className="h-9 flex-none gap-1.5 px-3">
                    {form}<span className="rounded-sm bg-foreground/10 px-1 text-[10px] leading-4 text-muted-foreground">{tickerSearchFilings.filter((filing) => filing.form === form).length}</span>
                  </TabsTrigger>
                ))}
              </TabsList>
            </Tabs>
          )}
        </CardHeader>
        <CardContent className="flex min-w-0 flex-col gap-4 pt-4">
          {!tickerQuery.trim() && itemOptions.length > 0 && (
            <Tabs value={selectedItem} onValueChange={changeItem} className="min-w-0">
              <MotionTabsList
                ref={itemFilterListRef}
                variant="default"
                style={{ height: itemPanelHeight }}
                onHoverStart={() => itemFilterProgress.set(1)}
                onHoverEnd={() => itemFilterProgress.set(0)}
                className="relative block w-full overflow-hidden rounded-lg bg-muted p-0"
              >
                <SecItemFilterTrigger value="all" title="All items" displayValue="All" count={itemCounts.all} index={0} width={itemFilterWidth} progress={itemFilterProgress} />
                {itemOptions.map(([item, description], index) => (
                  <SecItemFilterTrigger
                    key={item}
                    value={item}
                    title={description}
                    count={itemCounts.items.get(item.toUpperCase()) ?? 0}
                    index={index + 1}
                    width={itemFilterWidth}
                    progress={itemFilterProgress}
                  />
                ))}
              </MotionTabsList>
            </Tabs>
          )}
          {currentError && (
            <div className="flex items-center justify-between gap-3 rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm">
              <p className="text-destructive">{currentError}{!tickerQuery.trim() && filings.length ? " Showing saved data." : ""}</p>
              <Button variant="outline" size="sm" onClick={retryCurrentSearch} disabled={refreshDisabled}>Retry</Button>
            </div>
          )}
          {currentLoading && !visibleFilings.length ? (
            <SecFilingsTableSkeleton />
          ) : visibleFilings.length ? (
            <Table>
              <TableHeader>
                <TableRow>
                  <SortableFilingHead direction={filingSort} onSort={changeFilingSort} />
                  <TableHead>Ticker</TableHead>
                  <TableHead>Company</TableHead>
                  <TableHead>Form</TableHead>
                  <TableHead className="text-end">Action</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {pagedFilings.map((filing) => (
                  <TableRow key={filing.accessionNumber}>
                    <TableCell className="text-muted-foreground"><time dateTime={filing.acceptanceTime} title={filing.acceptanceTime}>{formatEastern(filing.acceptanceTime)}</time></TableCell>
                    <TableCell>
                      <div className="flex flex-wrap gap-x-2">
                        {filing.tickers.length === 0 && <Badge variant="outline" className="text-muted-foreground">Unmapped</Badge>}
                        {filing.tickers.map((ticker) => (
                          <TradingViewCompanyHoverCard
                            key={ticker}
                            ticker={ticker}
                            triggerClassName="rounded-sm font-medium text-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                            onClick={(event) => {
                              event.preventDefault()
                              setTickerQuery(ticker)
                            }}
                          >
                            {ticker}
                          </TradingViewCompanyHoverCard>
                        ))}
                      </div>
                    </TableCell>
                    <TableCell className="max-w-56 truncate" title={filing.companyName}>{filing.companyName}</TableCell>
                    <TableCell>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-medium">{filing.form}</span>
                        {filing.items.map((item) => {
                          const definition = itemDefinition(filing.form, item)
                          return (
                            <Tooltip key={item}>
                              <TooltipTrigger render={
                                <button onClick={() => openPreview(filing, item)} aria-label={"Open item " + item + (definition ? ": " + definition : "")}>
                                  <Badge variant="secondary" className="cursor-pointer px-1.5 py-0 text-[11px] font-normal">{item}</Badge>
                                </button>
                              } />
                              <TooltipContent>{definition ?? "SEC filing item " + item}</TooltipContent>
                            </Tooltip>
                          )
                        })}
                      </div>
                    </TableCell>
                    <TableCell>
                      <div className="flex justify-end gap-1">
                        {hasItemPreview(filing) && (
                          <Button variant="ghost" size="icon-sm" onClick={() => openPreview(filing)} aria-label={"Preview " + filing.form + " filing for " + (filing.tickers.join(", ") || "unmapped filer")}>
                            <EyeIcon />
                          </Button>
                        )}
                        {filing.tickers[0] && (
                          <StockSnapshotAction ticker={filing.tickers[0]} onClick={() => {
                              const ticker = filing.tickers[0]!
                              setStockSnapshotTarget({ ticker, companyName: filing.companyName })
                              void fetchSnapshots([ticker])
                          }} />
                        )}
                        <Button nativeButton={false} variant="ghost" size="icon-sm" render={<a href={filing.filingUrl} target="_blank" rel="noreferrer" />} aria-label="Open original SEC filing">
                          <ExternalLinkIcon />
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          ) : (
            <Empty className="min-h-48">
              <EmptyHeader>
                <EmptyTitle>{displayedFilingsCount ? "No matching filings" : "No SEC filings available"}</EmptyTitle>
                <EmptyDescription>{displayedFilingsCount ? "Try another ticker or filing type." : "The SEC filing feed could not be loaded yet. Use refresh to try again."}</EmptyDescription>
              </EmptyHeader>
            </Empty>
          )}
          <DataTablePagination
            page={currentFilingPage}
            pageSize={filingPageSize}
            total={sortedFilings.length}
            pageCount={filingPageCount}
            onPageChange={setFilingPage}
            onPageSizeChange={setFilingPageSize}
          />
        </CardContent>
      </Card>

      <Sheet open={Boolean(preview)} onOpenChange={(open) => {
        if (!open) {
          documentRequestId.current += 1
          setPreview(null)
          setFilingDocument(null)
        }
      }}>
        <SheetContent side="right" className="w-full overflow-y-auto p-0 data-[side=right]:sm:w-[60vw]! data-[side=right]:sm:max-w-3xl!">
          {preview && (
            <>
              <SheetHeader className="border-b pe-14">
                <SheetTitle>{preview.filing.tickers.join(", ")} · {preview.filing.form}</SheetTitle>
                <SheetDescription>{filingEvent(preview.filing)} · {formatEastern(preview.filing.acceptanceTime)}</SheetDescription>
                <a href={preview.filing.filingUrl} target="_blank" rel="noreferrer" className="inline-flex w-fit items-center gap-1 text-xs font-medium text-primary hover:underline">
                  Open original SEC filing <ExternalLinkIcon className="size-3.5" />
                </a>
              </SheetHeader>
              {canNavigateItems && (
                <div className="flex flex-wrap items-center gap-1 border-b px-4 py-3">
                  <span className="me-1 text-xs leading-4 text-muted-foreground">Items</span>
                  {preview.filing.items.map((item) => (
                    <Button key={item} size="xs" variant={activeItem === item ? "secondary" : "outline"} onClick={() => setActiveItem(item)}>{item}</Button>
                  ))}
                </div>
              )}
              <div className="min-h-0 flex-1 px-4 py-3">
                {documentLoading ? (
                  <div className="flex min-h-40 items-center justify-center gap-2 text-sm text-muted-foreground"><LoaderCircleIcon className="size-4 animate-spin" />Loading filing document…</div>
                ) : documentError ? (
                  <div className="space-y-3 py-4"><p className="text-sm text-destructive">{documentError}</p><a href={preview.filing.filingUrl} target="_blank" rel="noreferrer" className="text-sm text-primary underline">Open the filing on SEC EDGAR</a></div>
                ) : filingDocument ? <SecFilingArticle {...filingDocument} activeItem={activeItem} /> : null}
              </div>
            </>
          )}
        </SheetContent>
      </Sheet>

      <StockSnapshotSheet
        target={stockSnapshotTarget}
        snapshot={stockSnapshotTarget ? snapshots[stockSnapshotTarget.ticker] : undefined}
        loading={stockSnapshotTarget ? Boolean(loadingByTicker[stockSnapshotTarget.ticker]) : false}
        error={stockSnapshotTarget ? errorsByTicker[stockSnapshotTarget.ticker] : undefined}
        onRetry={() => { if (stockSnapshotTarget) void fetchSnapshots([stockSnapshotTarget.ticker]) }}
        onOpenChange={(open) => { if (!open) setStockSnapshotTarget(null) }}
      />
    </div>
  )
}

function normalizedForm(form: string) {
  return (form.endsWith("/A") ? form.slice(0, -2) : form).toUpperCase()
}

function hasItemPreview(filing: SecFiling) {
  const form = normalizedForm(filing.form)
  return filing.items.length > 0 && (/^8-K/.test(form) || form === "1-U")
}

function groupForForm(form: string) {
  const normalized = normalizedForm(form)
  return allSecForms.find((entry) => entry.label.split(" / ").some((code) => normalizedForm(code) === normalized))
}

function countsByQuery(filings: SecFiling[]) {
  const counts: Record<string, number> = Object.fromEntries(allSecForms.map((form) => [form.query, 0]))
  for (const filing of filings) {
    const group = groupForForm(filing.form)
    if (group) counts[group.query] = (counts[group.query] ?? 0) + 1
  }
  return counts
}

function itemDefinition(form: string, code: string) {
  const items = groupForForm(form)?.items
  if (!items) return undefined
  return items[code] ?? Object.entries(items).find(([item]) => item.toUpperCase() === code.toUpperCase())?.[1]
}

function filingEvent(filing: SecFiling) {
  const descriptions = filing.items.map((item) => itemDefinition(filing.form, item)).filter((value): value is string => Boolean(value))
  return [...new Set(descriptions)].join(" / ") || groupForForm(filing.form)?.tooltip || "SEC filing"
}

function LiveRelativeTime({ value }: { value: number }) {
  const [now, setNow] = useState(() => Date.now())

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1_000)
    return () => window.clearInterval(timer)
  }, [])

  const seconds = Math.round((value - now) / 1000)
  const age = Math.abs(seconds)
  if (age < 60) return <>{age}s ago</>
  if (age < 3_600) return <>{Math.floor(age / 60)}m ago</>
  if (age < 86_400) return <>{Math.floor(age / 3_600)}h ago</>
  if (age < 604_800) return <>{Math.floor(age / 86_400)}d ago</>
  if (age < 2_592_000) return <>{Math.floor(age / 604_800)}w ago</>
  if (age < 31_536_000) return <>{Math.floor(age / 2_592_000)}mo ago</>
  return <>{Math.floor(age / 31_536_000)}y ago</>
}

function formatEastern(value: string) {
  const date = new Date(value)
  if (!Number.isFinite(date.getTime())) return "Time unavailable"
  return getDateTimeFormatter("en-US", {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    second: "2-digit",
    timeZone: "America/New_York",
  }).format(date)
}
