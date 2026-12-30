import type { NarrativeIntervalSnapshot, NarrativeRadarData, NarrativeTopic } from "@/lib/narrative-radar-types"
import { readPublishedJson } from "@/lib/published-data"

type NarrativeDefinition = { category: string; industries: { industry: string; narrative: string }[] }

function easternDate(date: Date) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/New_York",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date)
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]))
  return `${values.year}-${values.month}-${values.day}`
}

function topicId(category: string, industry: string) {
  return `${category}-${industry}`
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
}

async function readTopics(): Promise<NarrativeTopic[]> {
  const value = await readPublishedJson<NarrativeDefinition[]>("industry-interval/industry-narratives.json")
  return value.flatMap((group) => group.industries.map((entry) => ({
    id: topicId(group.category, entry.industry),
    category: group.category,
    industry: entry.industry,
    narrative: entry.narrative,
  })))
}

async function readHistory(): Promise<NarrativeIntervalSnapshot[]> {
  try {
    const value: unknown = await readPublishedJson<unknown>("industry-interval/industry-narratives-interval.json")
    if (!Array.isArray(value)) throw new Error("Narrative interval history must be an array.")
    return value.filter((entry): entry is NarrativeIntervalSnapshot => {
      if (!entry || typeof entry !== "object" || !("date" in entry) || !("intervals" in entry)) return false
      if (typeof entry.date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(entry.date)) return false
      if (!entry.intervals || typeof entry.intervals !== "object" || Array.isArray(entry.intervals)) return false
      return Object.values(entry.intervals).every((interval) =>
        interval === null || (typeof interval === "number" && Number.isFinite(interval) && interval >= 0),
      )
    })
  } catch (error) {
    if (error instanceof Error && error.message.includes("(404).")) return []
    throw error
  }
}

export async function getNarrativeRadarData(): Promise<NarrativeRadarData> {
  const [topics, snapshots] = await Promise.all([readTopics(), readHistory()])
  return { today: easternDate(new Date()), topics, snapshots }
}
