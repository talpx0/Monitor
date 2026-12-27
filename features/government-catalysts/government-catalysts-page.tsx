import sources from "@/app/(shell)/timeline/government-catalysts/government-sources.json"
import { GovernmentCatalystsTimeline } from "@/features/government-catalysts/government-catalysts-timeline"
import { loadGovernmentAnnouncements } from "@/features/government-catalysts/dod-data"

export async function GovernmentCatalystsPage() {
  const announcements = await loadGovernmentAnnouncements()

  return <GovernmentCatalystsTimeline groups={sources.groups} announcements={announcements} />
}
