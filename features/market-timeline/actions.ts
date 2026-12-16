"use server"

import { updateTag } from "next/cache"

import { TIMELINE_DRIVE_CACHE_TAG } from "@/features/market-timeline/data"

export async function refreshTimelineData() {
  updateTag(TIMELINE_DRIVE_CACHE_TAG)
}
