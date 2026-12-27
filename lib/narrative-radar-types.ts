export type NarrativeTopic = {
  id: string
  category: string
  industry: string
  narrative: string
}

/** The local history deliberately stores counts only, never RSS articles. */
export type NarrativeIntervalSnapshot = {
  date: string
  frequencies: Record<string, number>
}

export type NarrativeRadarData = {
  today: string
  topics: NarrativeTopic[]
  snapshots: NarrativeIntervalSnapshot[]
}
