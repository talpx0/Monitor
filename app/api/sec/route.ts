import { XMLParser } from "fast-xml-parser"
import { NextResponse } from "next/server"

import apiConfig from "./sec-api.json"
import type { SecFiling, SecFilingsPayload } from "@/features/sec-filings/types"
import { readPublishedJson } from "@/lib/published-data"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

const SEC_FEED_URL = "https://www.sec.gov/cgi-bin/browse-edgar?action=getcurrent&output=atom&owner=include&count=100"
const CACHE_TTL = 5 * 60 * 1000
const SEC_USER_AGENT = process.env.SEC_USER_AGENT ?? ""
const parser = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: "@_", trimValues: true, parseTagValue: false })
const secApiConfig = apiConfig as {
  filing_groups: Array<{ query: string; forms: string[] }>
  amendment_suffix?: string
}
const allowedForms = new Set(secApiConfig.filing_groups.flatMap((group) => group.forms.map((form) => form.toUpperCase())))
const amendmentSuffix = secApiConfig.amendment_suffix ?? "/A"
const cachedPayloads = new Map<string, { payload: SecFilingsPayload; cachedAt: number }>()
const refreshPromises = new Map<string, Promise<SecFilingsPayload>>()

type AtomEntry = {
  id?: string
  title?: string
  updated?: string
  published?: string
  summary?: string | { "#text"?: string }
  link?: { [key: string]: string } | Array<{ [key: string]: string }>
  category?: { [key: string]: string } | Array<{ [key: string]: string }>
}
type SubmissionRecent = Record<string, unknown[]>
type ParsedEntry = {
  cik: string
  accessionNumber: string
  filingUrl: string
  form: string
  companyName: string
  filedAt: string
  updatedAt: string
  items: string[]
}

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams
  const force = params.get("refresh") === "1"
  const query = (params.get("query") ?? "").trim().toUpperCase()
  const ticker = (params.get("ticker") ?? "").trim().toUpperCase()
  if (query && !/^[A-Z0-9 -]{1,24}$/.test(query)) {
    return NextResponse.json({ error: "Invalid SEC filing-type query." }, { status: 400 })
  }
  if (ticker && !/^[A-Z0-9.-]{1,10}$/.test(ticker)) {
    return NextResponse.json({ error: "Invalid ticker symbol." }, { status: 400 })
  }
  const cacheKey = ticker ? "ticker:" + ticker : query
  const cached = cachedPayloads.get(cacheKey)
  if (!force && cached && Date.now() - cached.cachedAt < CACHE_TTL) {
    return NextResponse.json(cached.payload, { headers: { "Cache-Control": "no-store" } })
  }
  try {
    let pending = refreshPromises.get(cacheKey)
    if (!pending) {
      pending = readPublishedJson<{ data: Array<[number, string, string, string]> }>("sec/sec-tickers.json")
        .then(({ data }) => ticker ? loadTickerFilings(ticker, data) : loadFilings(query, data))
      refreshPromises.set(cacheKey, pending)
    }
    const payload = await pending
    cachedPayloads.set(cacheKey, { payload, cachedAt: Date.now() })
    return NextResponse.json(payload, { headers: { "Cache-Control": "no-store" } })
  } catch (error) {
    const message = error instanceof Error ? error.message : "SEC filing feed is unavailable."
    return NextResponse.json({ error: message }, { status: 502, headers: { "Cache-Control": "no-store" } })
  } finally {
    refreshPromises.delete(cacheKey)
  }
}

async function loadTickerFilings(ticker: string, mappingRows: Array<[number, string, string, string]>): Promise<SecFilingsPayload> {
  if (!SEC_USER_AGENT.includes("@")) throw new Error("SEC_USER_AGENT must identify TALPX Monitor and include a contact email.")
  const row = mappingRows.find((candidate) => String(candidate[2]).trim().toUpperCase() === ticker)
  if (!row) throw new Error("No SEC company mapping was found for ticker " + ticker + ".")
  const cik = String(row[0]).padStart(10, "0")
  const response = await fetch("https://data.sec.gov/submissions/CIK" + cik + ".json", {
    headers: { "User-Agent": SEC_USER_AGENT, Accept: "application/json" },
    cache: "no-store",
    signal: AbortSignal.timeout(12_000),
  })
  if (!response.ok) throw new Error("SEC company submissions returned HTTP " + response.status + ".")
  const payload = await response.json() as {
    name?: string
    filings?: { recent?: SubmissionRecent }
  }
  const recent = payload.filings?.recent
  const accessions = Array.isArray(recent?.accessionNumber) ? recent.accessionNumber : []
  const companyName = payload.name ?? String(row[3] ?? ticker)
  const filings: SecFiling[] = []

  for (let index = 0; index < accessions.length && filings.length < 100; index += 1) {
    const form = normalizeWhitespace(String(recent?.form?.[index] ?? ""))
    if (!form || !isAllowedForm(form)) continue
    const accessionNumber = String(accessions[index] ?? "")
    const filedAt = String(recent?.filingDate?.[index] ?? "")
    if (!accessionNumber || !filedAt) continue
    const accessionPath = accessionNumber.replaceAll("-", "")
    const baseUrl = "https://www.sec.gov/Archives/edgar/data/" + Number(cik) + "/" + accessionPath + "/"
    const primaryDocument = String(recent?.primaryDocument?.[index] ?? "")
    const rawItems = String(recent?.items?.[index] ?? "")
    const acceptanceTime = String(recent?.acceptanceDateTime?.[index] ?? filedAt + "T00:00:00Z")

    filings.push({
      accessionNumber,
      cik,
      filingCik: cik,
      tickers: [ticker],
      exchange: row[3] ?? null,
      companyName,
      form,
      filedAt,
      acceptanceTime,
      items: rawItems.split(/\s*,\s*/).filter(Boolean),
      documentUrl: primaryDocument
        ? new URL(primaryDocument.split("/").map(encodeURIComponent).join("/"), baseUrl).toString()
        : baseUrl + accessionPath + ".txt",
      filingUrl: baseUrl + accessionNumber + "-index.htm",
    })
  }

  return { filings, fetchedAt: Date.now(), source: "SEC EDGAR" }
}

async function loadFilings(query: string, mappingRows: Array<[number, string, string, string]>): Promise<SecFilingsPayload> {
  if (!SEC_USER_AGENT.includes("@")) throw new Error("SEC_USER_AGENT must identify TALPX Monitor and include a contact email.")
  const url = new URL(SEC_FEED_URL)
  if (query) url.searchParams.set("type", query)
  const response = await fetch(url, { headers: { "User-Agent": SEC_USER_AGENT, Accept: "application/atom+xml" }, cache: "no-store", signal: AbortSignal.timeout(20_000) })
  if (!response.ok) throw new Error("SEC filing feed returned HTTP " + response.status + ".")
  const parsed = parser.parse(await response.text()) as { feed?: { entry?: AtomEntry | AtomEntry[] } }
  const rawEntries = parsed.feed?.entry
  const entries = (Array.isArray(rawEntries) ? rawEntries : rawEntries ? [rawEntries] : [])
    .map(parseEntry)
    .filter((entry): entry is ParsedEntry => entry !== null && isAllowedForm(entry.form))
  const tickersByCik = buildTickerIndex(mappingRows)
  const knownCIKs = [...new Set(entries
    .filter((entry) => isInsiderForm(entry.form) || (isItemForm(entry.form) && entry.items.length === 0))
    .map((entry) => entry.cik))]
  const submissionResults = await mapLimited(knownCIKs, 6, async (cik) => [cik, await getRecentSubmissions(cik)] as const)
  const submissionsByCik = new Map<string, SubmissionRecent>()
  for (const result of submissionResults) if (result?.[1]) submissionsByCik.set(result[0], result[1])

  const seen = new Set<string>()
  const filings: SecFiling[] = []
  for (const entry of entries) {
    if (seen.has(entry.accessionNumber)) continue
    const issuerCik = isInsiderForm(entry.form)
      ? await resolveInsiderIssuer(entry, submissionsByCik.get(entry.cik))
      : isOwnershipForm(entry.form) ? "" : entry.cik
    const mappedCompany = tickersByCik.get(issuerCik)
    if (!mappedCompany) continue
    const tickers = [mappedCompany.ticker]
    seen.add(entry.accessionNumber)
    const recent = submissionsByCik.get(entry.cik)
    const exact = recent ? findSubmission(recent, entry.accessionNumber) : null
    const form = normalizeWhitespace(entry.form)
    const items = exact?.items.length ? exact.items : entry.items
    const accessionPath = entry.accessionNumber.replaceAll("-", "")
    const baseUrl = "https://www.sec.gov/Archives/edgar/data/" + Number(entry.cik) + "/" + accessionPath + "/"
    const primaryDocument = exact?.primaryDocument
    const documentUrl = primaryDocument
      ? new URL(primaryDocument.split("/").map(encodeURIComponent).join("/"), baseUrl).toString()
      : baseUrl + accessionPath + ".txt"
    filings.push({
      accessionNumber: entry.accessionNumber,
      cik: issuerCik,
      filingCik: entry.cik,
      tickers,
      exchange: mappedCompany.exchange,
      companyName: entry.companyName,
      form,
      filedAt: entry.filedAt,
      acceptanceTime: exact?.acceptanceTime || entry.updatedAt,
      items,
      documentUrl,
      filingUrl: entry.filingUrl,
    })
  }
  filings.sort((a, b) => Date.parse(b.acceptanceTime) - Date.parse(a.acceptanceTime))
  return { filings, fetchedAt: Date.now(), source: "SEC EDGAR" }
}

function parseEntry(entry: AtomEntry): ParsedEntry | null {
  const links = Array.isArray(entry.link) ? entry.link : entry.link ? [entry.link] : []
  const filingUrl = links.find((link) => link["@_rel"] === "alternate")?.["@_href"] ?? links[0]?.["@_href"] ?? ""
  const cik = filingUrl.match(/\/edgar\/data\/(\d+)\//i)?.[1]
  const text = summaryText(entry.summary)
  const accessionNumber = (entry.id + " " + text).match(/\b(\d{10}-\d{2}-\d{6})\b/)?.[1]
    ?? filingUrl.match(/(\d{10}-\d{2}-\d{6})-index/i)?.[1]
  const title = normalizeWhitespace(entry.title ?? "")
  const titleForm = title.match(/^\s*([A-Z0-9-]+(?:\s+[A-Z0-9-]+)?(?:\/A)?)\s*[-–]/i)?.[1]
  const rawCategories = Array.isArray(entry.category) ? entry.category : entry.category ? [entry.category] : []
  const form = rawCategories.find((value) => value["@_scheme"]?.includes("form"))?.["@_term"] ?? titleForm ?? ""
  const companyName = title.replace(/^.*?\s[-–]\s*/, "").replace(/\s*\(\d{10}\).*$/, "").replace(/\s*\(Filer\).*$/i, "").trim()
  const filedAt = text.match(/Filed\s*:?\s*(\d{4}-\d{2}-\d{2})/i)?.[1] ?? (entry.published ?? entry.updated ?? "").slice(0, 10)
  const items = [...text.matchAll(/\bitems?\s*:?\s*((?:\d{1,2}\.\d{1,2}|\d{1,2})(?:\s*[,;and]+\s*(?:\d{1,2}\.\d{1,2}|\d{1,2}))*)/gi)]
    .flatMap((match) => match[1]!.split(/\s*[,;]\s*|\s+and\s+/i))
    .map((item) => item.trim())
    .filter(Boolean)
  if (!cik || !accessionNumber || !form) return null
  return { cik: cik.padStart(10, "0"), accessionNumber, filingUrl, form, companyName, filedAt, updatedAt: entry.updated ?? entry.published ?? "", items: [...new Set(items)] }
}

function summaryText(value: AtomEntry["summary"]) {
  const raw = typeof value === "string" ? value : value?.["#text"] ?? ""
  return raw.replace(/<br\s*\/?\s*>/gi, " ").replace(/<[^>]+>/g, " ").replace(/&nbsp;|&#160;/gi, " ")
    .replace(/&amp;/gi, "&").replace(/&quot;/gi, '"').replace(/&#39;|&apos;/gi, "'").replace(/&lt;/gi, "<").replace(/&gt;/gi, ">")
}

function buildTickerIndex(mappingRows: Array<[number, string, string, string]>) {
  const index = new Map<string, { ticker: string; exchange: string | null }>()
  for (const row of mappingRows) {
    if (!Array.isArray(row) || row.length < 3) continue
    const cik = String(row[0]).padStart(10, "0")
    const ticker = String(row[2]).trim().toUpperCase()
    if (ticker && !index.has(cik)) {
      index.set(cik, { ticker, exchange: String(row[3] ?? "").trim() || null })
    }
  }
  return index
}


async function getRecentSubmissions(cik: string): Promise<SubmissionRecent | null> {
  const response = await fetch("https://data.sec.gov/submissions/CIK" + cik + ".json", {
    headers: { "User-Agent": SEC_USER_AGENT, Accept: "application/json" },
    cache: "no-store",
    signal: AbortSignal.timeout(12_000),
  })
  if (!response.ok) return null
  const payload = await response.json() as { filings?: { recent?: SubmissionRecent } }
  return payload.filings?.recent ?? null
}

function isInsiderForm(form: string) {
  return ["3", "4", "5"].includes(baseForm(form))
}

function isItemForm(form: string) {
  const base = baseForm(form)
  return ["8-K", "1-U", "8-K12B", "8-K12G3", "8-K15D5"].includes(base)
}

function isOwnershipForm(form: string) {
  const normalized = baseForm(form)
  return isInsiderForm(normalized)
    || normalized.includes("13D")
    || normalized.includes("13G")
    || normalized === "144"
    || normalized.startsWith("13F-")
}

function baseForm(form: string) {
  const normalized = normalizeWhitespace(form).toUpperCase()
  return normalized.endsWith(amendmentSuffix.toUpperCase())
    ? normalized.slice(0, -amendmentSuffix.length)
    : normalized
}

async function resolveInsiderIssuer(entry: ParsedEntry, recent: SubmissionRecent | undefined) {
  const details = recent ? findSubmission(recent, entry.accessionNumber) : null
  const primaryDocument = details?.primaryDocument
  if (!primaryDocument || primaryDocument.includes("..") || primaryDocument.startsWith("/")) return ""
  const accessionPath = entry.accessionNumber.replaceAll("-", "")
  const documentPath = primaryDocument.split("/").map(encodeURIComponent).join("/")
  const url = "https://www.sec.gov/Archives/edgar/data/" + Number(entry.cik) + "/" + accessionPath + "/" + documentPath
  try {
    const response = await fetch(url, {
      headers: { "User-Agent": SEC_USER_AGENT, Accept: "application/xml,text/xml,text/html;q=0.9,*/*;q=0.8" },
      cache: "no-store",
      signal: AbortSignal.timeout(12_000),
    })
    if (!response.ok) return ""
    const body = await response.text()
    const match = body.match(/<issuerCik>\s*(\d{1,10})\s*<\/issuerCik>/i)
      ?? body.match(/<issuerCIK>\s*(\d{1,10})\s*<\/issuerCIK>/i)
    return match?.[1]?.padStart(10, "0") ?? ""
  } catch {
    return ""
  }
}

function findSubmission(recent: SubmissionRecent, accessionNumber: string) {
  const accessions = Array.isArray(recent.accessionNumber) ? recent.accessionNumber : []
  const index = accessions.findIndex((value) => value === accessionNumber)
  if (index < 0) return null
  const get = (key: string) => Array.isArray(recent[key]) ? recent[key]?.[index] : undefined
  const rawItems = String(get("items") ?? "")
  return {
    acceptanceTime: String(get("acceptanceDateTime") ?? ""),
    primaryDocument: String(get("primaryDocument") ?? ""),
    items: rawItems.split(/\s*,\s*/).filter(Boolean),
  }
}

function normalizeWhitespace(value: string) {
  return value.replace(/\s+/g, " ").trim()
}

function isAllowedForm(form: string) {
  const normalized = normalizeWhitespace(form).toUpperCase()
  if (allowedForms.has(normalized)) return true
  return normalized.endsWith(amendmentSuffix.toUpperCase())
    && allowedForms.has(normalized.slice(0, -amendmentSuffix.length))
}

async function mapLimited<T, R>(values: T[], limit: number, callback: (value: T) => Promise<R>) {
  const results: Array<R | null> = Array(values.length).fill(null)
  let next = 0
  await Promise.all(Array.from({ length: Math.min(limit, values.length) }, async () => {
    while (next < values.length) {
      const index = next++
      try {
        results[index] = await callback(values[index]!)
      } catch {
        results[index] = null
      }
    }
  }))
  return results
}
