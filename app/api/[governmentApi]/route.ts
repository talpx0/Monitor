import { NextResponse } from "next/server"

import { loadGovernmentAnnouncements } from "@/features/government-timeline/government-timeline-data"
import { governmentPages } from "@/features/government-timeline/government-timeline-source-catalog"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

type RouteContext = {
  params: Promise<{ governmentApi: string }>
}

export async function GET(_request: Request, { params }: RouteContext) {
  const { governmentApi } = await params
  const page = governmentPages.find((item) => item.slug === governmentApi)
  if (!page) {
    return NextResponse.json({ error: "Unknown government feed." }, { status: 404 })
  }

  try {
    const groupIds = new Set(page.groupIds)
    const announcements = (await loadGovernmentAnnouncements())
      .filter((announcement) => groupIds.has(announcement.groupId))
    return NextResponse.json({ page: { slug: page.slug, label: page.label }, announcements }, {
      headers: {
        "Cache-Control": "no-store, max-age=0",
        "X-Content-Type-Options": "nosniff",
      },
    })
  } catch (error) {
    console.error(`Government feed ${governmentApi} failed.`, error)
    return NextResponse.json({ error: "Government announcements are temporarily unavailable." }, {
      status: 502,
      headers: { "Cache-Control": "no-store, max-age=0" },
    })
  }
}
