import { randomUUID } from "node:crypto"
import { mkdir, readFile, rename, writeFile } from "node:fs/promises"
import path from "node:path"
import { XMLParser } from "fast-xml-parser"

const dataDirectory = path.join(process.cwd(), "data", "industry-interval")
const narrativesPath = path.join(dataDirectory, "industry-narratives.json")
const intervalsPath = path.join(dataDirectory, "industry-narratives-interval.json")
const retentionDays = 180
const maxRequestsPerSecond = 8
const maxConcurrentRequests = 8
const parser = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: "@_", trimValues: true, parseTagValue: false })

function easternDate(date) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/New_York",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date)
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]))
  return `${values.year}-${values.month}-${values.day}`
}

function topicId(category, industry) {
  return `${category}-${industry}`
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
}

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

const requestStarts = []
async function waitForRequestSlot() {
  while (true) {
    const now = Date.now()
    while (requestStarts.length && now - requestStarts[0] >= 1_000) requestStarts.shift()
    if (requestStarts.length < maxRequestsPerSecond) {
      requestStarts.push(now)
      return
    }
    await delay(Math.max(20, 1_000 - (now - requestStarts[0])))
  }
}

function getItems(value) {
  const raw = value?.rss?.channel?.item
  if (Array.isArray(raw)) return raw
  return raw && typeof raw === "object" ? [raw] : []
}

async function fetchFrequency(query, sampledAt) {
  const url = new URL("https://news.google.com/rss/search")
  url.searchParams.set("q", `(${query}) when:1d`)
  url.searchParams.set("hl", "en-US")
  url.searchParams.set("gl", "US")
  url.searchParams.set("ceid", "US:en")

  let lastError
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      await waitForRequestSlot()
      const response = await fetch(url, {
        signal: AbortSignal.timeout(20_000),
        headers: { "User-Agent": "Monitor Narrative Radar/1.0" },
      })
      if (!response.ok) throw new Error(`Google News RSS returned ${response.status}`)
      const parsed = parser.parse(await response.text())
      const cutoff = sampledAt - 24 * 60 * 60 * 1_000
      const seen = new Set()
      for (const item of getItems(parsed)) {
        const publishedAt = typeof item.pubDate === "string" ? Date.parse(item.pubDate) : Number.NaN
        if (!Number.isFinite(publishedAt) || publishedAt < cutoff || publishedAt > sampledAt + 5 * 60 * 1_000) continue
        const key = [item.guid, item.link, item.title].find((part) => typeof part === "string" && part.trim())
        if (typeof key === "string") seen.add(key.trim())
      }
      return seen.size
    } catch (error) {
      lastError = error
      if (attempt < 2) await delay(500 * (attempt + 1))
    }
  }
  throw lastError instanceof Error ? lastError : new Error("Google News RSS request failed.")
}

async function mapLimit(items, limit, work) {
  const results = new Array(items.length)
  let cursor = 0
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (cursor < items.length) {
      const index = cursor++
      results[index] = await work(items[index])
    }
  }))
  return results
}

async function main() {
  await mkdir(dataDirectory, { recursive: true })
  const sampledAt = Date.now()
  const date = easternDate(new Date(sampledAt))
  const groups = JSON.parse(await readFile(narrativesPath, "utf8"))
  const topics = groups.flatMap((group) => group.industries.map((industry) => ({
    id: topicId(group.category, industry.industry),
    query: industry.narrative,
  })))
  const history = JSON.parse(await readFile(intervalsPath, "utf8"))
  if (!Array.isArray(history)) throw new Error("Narrative interval history must contain an array.")
  if (history.some((snapshot) => snapshot.date === date)) {
    console.info(`Narrative intervals already have a ${date} snapshot; no second fetch was made.`)
    return
  }

  console.info(`Fetching ${topics.length} Google News RSS narrative frequencies for ${date}.`)
  const counts = await mapLimit(topics, maxConcurrentRequests, async (topic) => [topic.id, await fetchFrequency(topic.query, sampledAt)])
  const frequencies = Object.fromEntries(counts)
  const next = [...history.filter((snapshot) => snapshot.date !== date), { date, frequencies }]
    .sort((left, right) => left.date.localeCompare(right.date))
    .slice(-retentionDays)
  const temporaryPath = `${intervalsPath}.${randomUUID()}.tmp`
  await writeFile(temporaryPath, `${JSON.stringify(next, null, 2)}\n`, { flag: "wx" })
  await rename(temporaryPath, intervalsPath)
  console.info(`Saved ${Object.keys(frequencies).length} frequency counts; no article content was stored.`)
}

main().catch((error) => {
  console.error("Narrative interval update failed.", error)
  process.exitCode = 1
})
