import { NextResponse } from "next/server"

import { getNarrativeRadarData } from "@/lib/narrative-radar"

export const dynamic = "force-dynamic"

export async function GET() {
  try {
    return NextResponse.json(await getNarrativeRadarData(), {
      headers: { "Cache-Control": "no-store, max-age=0" },
    })
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Narrative Radar data could not be loaded." }, { status: 500 })
  }
}
