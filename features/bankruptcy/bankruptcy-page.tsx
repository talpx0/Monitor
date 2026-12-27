"use client"

import { AlertTriangleIcon, ArrowDownIcon, ArrowUpIcon, FileTextIcon, RefreshCwIcon } from "lucide-react"
import { useCallback, useEffect, useMemo, useRef, useState } from "react"

import { Button } from "@/components/ui/button"
import { Card, CardHeader, CardTitle } from "@/components/ui/card"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Skeleton } from "@/components/ui/skeleton"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { PanelScrollArea } from "@/components/ui/panel-scroll-area"
import { getDateTimeFormatter } from "@/lib/intl-formatters"

type BankruptcyRecord = {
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
  docketUrl: string | null
  documentUrl: string | null
  guid: string
  publishedAt: string | null
  feedLastBuildDate: string | null
}
type BankruptcyPayload = {
  records: BankruptcyRecord[]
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

const ALL = "all"
type SortDirection = "asc" | "desc"
const REFRESH_INTERVAL_MS = 120_000
const easternShortDateTimeFormatter = getDateTimeFormatter("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZone: "America/New_York" })
const easternDateTimeFormatter = getDateTimeFormatter("en-US", { dateStyle: "full", timeStyle: "long", timeZone: "America/New_York" })

export function BankruptcyPage() {
  const [payload, setPayload] = useState<BankruptcyPayload | null>(null)
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [court, setCourt] = useState(ALL)
  const [chapter, setChapter] = useState(ALL)
  const [petitionType, setPetitionType] = useState(ALL)
  const [visibleCount, setVisibleCount] = useState(100)
  const [timeSort, setTimeSort] = useState<SortDirection>("desc")
  const requestInProgress = useRef(false)

  const load = useCallback(async (initial = false, forceRefresh = false) => {
    if (requestInProgress.current) return
    requestInProgress.current = true
    if (initial) setLoading(true)
    else setRefreshing(true)
    try {
      const accumulated = new Map<string, BankruptcyRecord>()
      const params = new URLSearchParams({ stream: "1" })
      if (forceRefresh) params.set("refresh", "1")
      const response = await fetch(`/api/bankruptcy?${params}`, { cache: "no-store" })
      if (!response.ok || !response.body) {
        const result = await response.json().catch(() => ({})) as { error?: string }
        throw new Error(result.error || "Bankruptcy feeds could not be loaded.")
      }

      const reader = response.body.getReader()
      const decoder = new TextDecoder()
      let buffer = ""
      let receivedFeed = false

      const processLine = (line: string) => {
        if (!line.trim()) return
        const result = JSON.parse(line) as {
          type?: string
          error?: string
          records?: BankruptcyRecord[]
          metadata?: BankruptcyPayload["metadata"]
        }
        if (result.type === "error") throw new Error(result.error || "Bankruptcy feeds could not be loaded.")
        if (result.type !== "feed" || !result.metadata || !result.records) return
        for (const record of result.records) {
          const eventKey = record.docketEvent?.trim()
          const caseKey = record.caseNumber?.trim()
          const key = caseKey && eventKey
            ? `${record.courtCode}:${caseKey}:${eventKey}`
            : record.guid
          accumulated.set(key, record)
        }
        const records = [...accumulated.values()].sort((left, right) =>
          (Date.parse(right.publishedAt ?? "") || 0) - (Date.parse(left.publishedAt ?? "") || 0))
        setPayload({
          records,
          metadata: {
            ...result.metadata,
            totalRecords: records.length,
          },
        })
        setError(null)
        if (!receivedFeed) setLoading(false)
        receivedFeed = true
      }

      try {
        while (true) {
          const { value, done } = await reader.read()
          buffer += decoder.decode(value, { stream: !done })
          const lines = buffer.split("\n")
          buffer = lines.pop() ?? ""
          for (const line of lines) processLine(line)
          if (done) break
        }
        if (buffer.trim()) processLine(buffer)
      } finally {
        reader.releaseLock()
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Bankruptcy feeds could not be loaded.")
    } finally {
      requestInProgress.current = false
      setLoading(false)
      setRefreshing(false)
    }
  }, [])

  useEffect(() => {
    const initialRequest = window.setTimeout(() => void load(true), 0)
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") void load()
    }, REFRESH_INTERVAL_MS)
    return () => {
      window.clearTimeout(initialRequest)
      window.clearInterval(timer)
    }
  }, [load])

  const sourceRecords = payload?.records
  const chapters = useMemo(() => uniqueSorted(sourceRecords?.map((record) => record.bankruptcyChapter)), [sourceRecords])
  const petitionTypes = useMemo(() => uniqueSorted(sourceRecords?.map((record) => record.petitionType)), [sourceRecords])
  const records = useMemo(() => {
    return (sourceRecords ?? []).filter((record) =>
      (court === ALL || record.courtCode === court)
      && (chapter === ALL || record.bankruptcyChapter === chapter)
      && (petitionType === ALL || record.petitionType === petitionType),
    ).sort((left, right) => {
      const leftTime = left.publishedAt ? Date.parse(left.publishedAt) : Number.NaN
      const rightTime = right.publishedAt ? Date.parse(right.publishedAt) : Number.NaN
      if (!Number.isFinite(leftTime)) return Number.isFinite(rightTime) ? 1 : 0
      if (!Number.isFinite(rightTime)) return -1
      return timeSort === "asc" ? leftTime - rightTime : rightTime - leftTime
    })
  }, [chapter, court, petitionType, sourceRecords, timeSort])
  const visibleRecords = records.slice(0, visibleCount)

  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-4">
      <Card className="gap-4">
        <CardHeader className="flex flex-row flex-wrap items-center gap-3">
          <div>
            <CardTitle className="font-heading text-xl">Nationwide Bankruptcy Dockets</CardTitle>
            <p className="mt-1 text-sm text-muted-foreground">Public CM/ECF RSS entries from bankruptcy courts.</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Metric label="Feeds online" value={payload ? `${payload.metadata.successfulFeeds}/${payload.metadata.totalConfiguredFeeds}` : "—"} />
            <Metric label="Docket entries" value={payload ? String(payload.metadata.totalRecords) : "—"} />
          </div>
          <div className="ms-auto flex shrink-0 items-center gap-2 text-xs text-muted-foreground">
            <Button variant="outline" size="icon-sm" disabled={refreshing} onClick={() => void load(false, true)} aria-label={refreshing ? "Refreshing bankruptcy feeds" : "Refresh bankruptcy feeds"} title={refreshing ? "Refreshing bankruptcy feeds" : "Refresh bankruptcy feeds"}>
              <RefreshCwIcon className={refreshing ? "animate-spin" : undefined} />
            </Button>
            {payload?.metadata.lastSuccessfulRefresh && (
              <span aria-live="polite" title={formatDate(payload.metadata.lastSuccessfulRefresh)}>
                <BankruptcyRelativeTime value={Date.parse(payload.metadata.lastSuccessfulRefresh)} />
              </span>
            )}
          </div>
        </CardHeader>
      </Card>

      <Card className="min-h-0 gap-0 rounded-2xl border py-4 ring-0">
        <CardHeader className="gap-4 border-b pb-4">
          <div className="flex flex-wrap items-center gap-3">
            <label className="flex items-center gap-2 text-sm text-muted-foreground">
              <span>Court</span>
              <Select value={court} onValueChange={(value) => { if (value) { setCourt(value); setVisibleCount(100) } }}>
                <SelectTrigger className="w-64" aria-label="Filter by court"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value={ALL}>All courts</SelectItem>
                  {(payload?.metadata.courts ?? []).map((item) => <SelectItem key={item.code} value={item.code}>{item.courtName}</SelectItem>)}
                </SelectContent>
              </Select>
            </label>
            <FilterSelect label="Chapter" value={chapter} values={chapters} onChange={(value) => { setChapter(value); setVisibleCount(100) }} />
            <FilterSelect label="Petition type" value={petitionType} values={petitionTypes} onChange={(value) => { setPetitionType(value); setVisibleCount(100) }} />
          </div>
        </CardHeader>

        {error && <p role="status" className="m-4 rounded-md border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">{error}{payload ? " Showing the last loaded records." : ""}</p>}
        {loading && !payload ? (
          <div className="space-y-0 p-4" aria-label="Loading bankruptcy entries" aria-busy="true">
            <div className="grid grid-cols-5 gap-4 border-b px-2 py-3">{Array.from({ length: 5 }, (_, index) => <Skeleton key={index} className="h-5 w-16" />)}</div>
            {Array.from({ length: 5 }, (_, index) => <Skeleton key={index} className="mt-2 h-12 w-full" />)}
          </div>
        ) : records.length ? (
          <PanelScrollArea className="max-h-[calc(100dvh-15rem)] min-h-72 overflow-auto">
            <Table>
              <TableHeader className="sticky top-0 z-10 bg-card">
                <TableRow>
                  <TableHead className="w-36" aria-sort={timeSort === "asc" ? "ascending" : "descending"}>
                    <button type="button" onClick={() => setTimeSort((current) => current === "asc" ? "desc" : "asc")} className="inline-flex items-center gap-1.5 hover:text-foreground">
                      Time (ET)
                      {timeSort === "asc" ? <ArrowUpIcon className="size-3.5 text-muted-foreground" aria-hidden="true" /> : <ArrowDownIcon className="size-3.5 text-muted-foreground" aria-hidden="true" />}
                    </button>
                  </TableHead>
                  <TableHead>Debtor</TableHead>
                  <TableHead className="w-24">Chapter</TableHead>
                  <TableHead>Event</TableHead>
                  <TableHead className="w-16 text-center">Action</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {visibleRecords.map((record) => <BankruptcyRecordRow key={record.id} record={record} />)}
              </TableBody>
            </Table>
            {visibleRecords.length < records.length && (
              <div className="flex justify-center border-t p-3">
                <Button variant="outline" size="sm" onClick={() => setVisibleCount((count) => count + 100)}>Load more entries</Button>
              </div>
            )}
          </PanelScrollArea>
        ) : (
          <div className="flex min-h-52 flex-col items-center justify-center gap-2 p-6 text-center text-muted-foreground">
            {payload?.metadata.successfulFeeds === 0 && !payload.records.length ? <AlertTriangleIcon className="size-5" /> : null}
            <p>
              {payload?.metadata.successfulFeeds === 0 && !payload.records.length
                ? "No court feeds are currently available."
                : "No qualifying corporate bankruptcy docket entries match these filters."}
            </p>
          </div>
        )}
      </Card>
    </div>
  )
}

function BankruptcyRecordRow({ record }: { record: BankruptcyRecord }) {
  return (
    <TableRow>
      <TableCell className="text-muted-foreground" title={record.publishedAt ? easternDateTimeFormatter.format(new Date(record.publishedAt)) : undefined}>
        <time dateTime={record.publishedAt ?? undefined}>{record.publishedAt ? easternShortDateTimeFormatter.format(new Date(record.publishedAt)) : "—"}</time>
      </TableCell>
      <TableCell className="max-w-72">
        <span className="block truncate font-medium" title={record.debtorName ?? undefined}>{record.debtorName ?? "Debtor not identified"}</span>
        {record.caseNumber && <span className="font-mono text-xs text-muted-foreground">{record.caseNumber}</span>}
      </TableCell>
      <TableCell className={`font-medium tabular-nums ${chapterColor(record.bankruptcyChapter)}`}>
        {record.bankruptcyChapter ?? "—"}
      </TableCell>
      <TableCell className="max-w-96">
        <span className="block truncate" title={record.descriptionText || record.docketEvent || "Docket entry"}>{record.docketEvent || record.descriptionText || "Docket entry"}</span>
      </TableCell>
      <TableCell className="text-center">
        {record.docketUrl ? (
          <a href={record.docketUrl} target="_blank" rel="noreferrer" aria-label={`Open ${record.caseNumber ?? "case"} docket at ${record.courtName}`} title="Open docket (may require PACER)" className="inline-flex size-7 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring">
            <FileTextIcon className="size-4" />
          </a>
        ) : "—"}
      </TableCell>
    </TableRow>
  )
}

function FilterSelect({ label, value, values, onChange }: { label: string; value: string; values: string[]; onChange: (value: string) => void }) {
  return (
    <label className="flex items-center gap-2 text-sm text-muted-foreground">
      <span>{label}</span>
      <Select value={value} onValueChange={(next) => next && onChange(next)}>
        <SelectTrigger className="min-w-28" aria-label={`Filter by ${label.toLowerCase()}`}><SelectValue /></SelectTrigger>
        <SelectContent>
          <SelectItem value={ALL}>All</SelectItem>
          {values.map((item) => <SelectItem key={item} value={item}>{item}</SelectItem>)}
        </SelectContent>
      </Select>
    </label>
  )
}

function Metric({ label, value }: { label: string; value: string }) {
  return <div className="min-w-28 rounded-lg bg-muted/60 px-3 py-2"><p className="text-xs text-muted-foreground">{label}</p><p className="mt-0.5 font-mono text-base tabular-nums">{value}</p></div>
}

function uniqueSorted(values: Array<string | null | undefined> | undefined) {
  return [...new Set((values ?? []).filter((value): value is string => Boolean(value)))].sort((left, right) => left.localeCompare(right, undefined, { numeric: true }))
}

function formatDate(value: string) {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return "Time unavailable"
  return new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" }).format(date)
}

function BankruptcyRelativeTime({ value }: { value: number }) {
  const [now, setNow] = useState(() => Date.now())

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1_000)
    return () => window.clearInterval(timer)
  }, [])

  if (!Number.isFinite(value)) return <>Time unavailable</>
  const seconds = Math.max(0, Math.floor((now - value) / 1_000))
  if (seconds < 60) return <>{seconds}s ago</>
  if (seconds < 3_600) return <>{Math.floor(seconds / 60)}m ago</>
  if (seconds < 86_400) return <>{Math.floor(seconds / 3_600)}h ago</>
  if (seconds < 604_800) return <>{Math.floor(seconds / 86_400)}d ago</>
  if (seconds < 2_592_000) return <>{Math.floor(seconds / 604_800)}w ago</>
  if (seconds < 31_536_000) return <>{Math.floor(seconds / 2_592_000)}mo ago</>
  return <>{Math.floor(seconds / 31_536_000)}y ago</>
}

function chapterColor(chapter: string | null) {
  if (chapter === "7") return "text-red-500"
  if (chapter === "11") return "text-orange-500"
  return "text-foreground"
}
