import { governmentPages, governmentSourceCatalog } from "@/features/government-timeline/government-timeline-source-catalog"
import { GovernmentTimeline } from "@/features/government-timeline/government-timeline"
import { loadGovernmentAnnouncements } from "@/features/government-timeline/government-timeline-data"

export async function GovernmentTimelinePage({ pageSlug = "government-dod" }: { pageSlug?: string }) {
  const page = governmentPages.find((item) => item.slug === pageSlug) ?? governmentPages[0]!
  const pageGroups = governmentSourceCatalog.groups.filter((group) => page.groupIds.includes(group.id))
  const configuredGroups = new Set(page.groupIds)
  const announcements = (await loadGovernmentAnnouncements())
    .filter((announcement) => configuredGroups.has(announcement.groupId))

  return (
    <GovernmentTimeline
      groups={pageGroups}
      announcements={announcements}
      currentPageSlug={page.slug}
      pages={governmentPages.map(({ slug, label, href }) => ({ slug, label, href }))}
    />
  )
}
