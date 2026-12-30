import { governmentPages } from "@/features/government-timeline/government-timeline-source-catalog"
import { GovernmentTimeline } from "@/features/government-timeline/government-timeline"

export function GovernmentTimelinePage({ pageSlug = "government-dod" }: { pageSlug?: string }) {
  const page = governmentPages.find((item) => item.slug === pageSlug) ?? governmentPages[0]!

  return (
    <GovernmentTimeline
      key={page.slug}
      pageSlug={page.slug}
      groups={page.groups}
    />
  )
}
