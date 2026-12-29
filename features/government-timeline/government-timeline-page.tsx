import { governmentPages, governmentSourceCatalog } from "@/features/government-timeline/government-timeline-source-catalog"
import { GovernmentTimeline } from "@/features/government-timeline/government-timeline"
import { loadGovernmentAnnouncements } from "@/features/government-timeline/government-timeline-data"

export async function GovernmentTimelinePage({ pageSlug = "government-dod" }: { pageSlug?: string }) {
  const page = governmentPages.find((item) => item.slug === pageSlug) ?? governmentPages[0]!
  const announcements = await loadGovernmentAnnouncements(page.groups)

  return (
    <GovernmentTimeline
      groups={page.groups}
      announcements={announcements}
    />
  )
}
