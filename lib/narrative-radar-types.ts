export type NarrativeTopic = {
  id: string
  category: string
  industry: string
  narrative: string
}

/** Daily average publication intervals in minutes; null means too few valid RSS dates. */
export type NarrativeIntervalSnapshot = {
  date: string
  intervals: Record<string, number | null>
}

export type NarrativeRadarData = {
  today: string
  topics: NarrativeTopic[]
  snapshots: NarrativeIntervalSnapshot[]
}
