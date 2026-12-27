import { readFile } from "node:fs/promises"
import path from "node:path"

import type { NarrativeIntervalSnapshot, NarrativeRadarData, NarrativeTopic } from "@/lib/narrative-radar-types"

type NarrativeDefinition = { category: string; industries: { industry: string; narrative: string }[] }

const dataDirectory = path.join(process.cwd(), "data", "industry-interval")
const narrativesPath = path.join(dataDirectory, "industry-narratives.json")
const historyPath = path.join(dataDirectory, "industry-narratives-interval.json")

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
  const value = JSON.parse(await readFile(narrativesPath, "utf8")) as NarrativeDefinition[]
  return value.flatMap((group) => group.industries.map((entry) => ({
    id: topicId(group.category, entry.industry),
    category: group.category,
    industry: entry.industry,
    narrative: entry.narrative,
  })))
}

async function readHistory(): Promise<NarrativeIntervalSnapshot[]> {
  try {
    const value: unknown = JSON.parse(await readFile(historyPath, "utf8"))
    if (!Array.isArray(value)) throw new Error("Narrative interval history must be an array.")
    return value.filter((entry): entry is NarrativeIntervalSnapshot =>
      Boolean(entry && typeof entry === "object" && /^\d{4}-\d{2}-\d{2}$/.test(entry.date) && entry.frequencies && typeof entry.frequencies === "object"),
    )
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return []
    throw error
  }
}

export async function getNarrativeRadarData(): Promise<NarrativeRadarData> {
  const [topics, snapshots] = await Promise.all([readTopics(), readHistory()])
  return { today: easternDate(new Date()), topics, snapshots }
}
