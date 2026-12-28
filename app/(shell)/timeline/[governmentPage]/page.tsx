import type { Metadata } from "next"
import { notFound } from "next/navigation"
import { connection } from "next/server"

import { GovernmentTimelinePage } from "@/features/government-timeline/government-timeline-page"
import { governmentPages } from "@/features/government-timeline/government-timeline-source-catalog"

type PageProps = {
  params: Promise<{ governmentPage: string }>
}

export function generateStaticParams() {
  return governmentPages.map((page) => ({ governmentPage: page.slug }))
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { governmentPage } = await params
  const page = governmentPages.find((item) => item.slug === governmentPage)
  return { title: page ? `${page.label} · Government` : "Government" }
}

export default async function Page({ params }: PageProps) {
  const { governmentPage } = await params
  if (!governmentPages.some((page) => page.slug === governmentPage)) notFound()

  await connection()
  return <GovernmentTimelinePage pageSlug={governmentPage} />
}
