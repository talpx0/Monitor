import defense from "@/app/(shell)/timeline/[governmentPage]/dod.json"
import energy from "@/app/(shell)/timeline/[governmentPage]/doe.json"
import commerce from "@/app/(shell)/timeline/[governmentPage]/doc.json"
import health from "@/app/(shell)/timeline/[governmentPage]/hhs.json"
import treasury from "@/app/(shell)/timeline/[governmentPage]/treasury.json"
import interior from "@/app/(shell)/timeline/[governmentPage]/doi.json"
import homelandSecurity from "@/app/(shell)/timeline/[governmentPage]/dhs.json"
import transportation from "@/app/(shell)/timeline/[governmentPage]/dot.json"
import otherAgencies from "@/app/(shell)/timeline/[governmentPage]/other-agencies.json"

export const governmentSourceCatalog = {
  groups: [
    defense,
    energy,
    commerce,
    health,
    treasury,
    interior,
    homelandSecurity,
    transportation,
    ...otherAgencies,
  ],
}

export interface GovernmentPageDefinition {
  slug: string
  label: string
  href: string
  groupIds: string[]
}

export const governmentPages: GovernmentPageDefinition[] = [
  { slug: "government-dod", label: "Department of Defense", href: "/timeline/government-dod", groupIds: ["dod"] },
  { slug: "government-doe", label: "Department of Energy", href: "/timeline/government-doe", groupIds: ["doe"] },
  { slug: "government-doc", label: "Department of Commerce", href: "/timeline/government-doc", groupIds: ["doc"] },
  { slug: "government-hhs", label: "Health and Human Services", href: "/timeline/government-hhs", groupIds: ["hhs"] },
  { slug: "government-treasury", label: "Department of the Treasury", href: "/timeline/government-treasury", groupIds: ["treasury"] },
  { slug: "government-doi", label: "Department of the Interior", href: "/timeline/government-doi", groupIds: ["doi"] },
  { slug: "government-dhs", label: "Department of Homeland Security", href: "/timeline/government-dhs", groupIds: ["dhs"] },
  { slug: "government-dot", label: "Department of Transportation", href: "/timeline/government-dot", groupIds: ["dot"] },
  { slug: "government-other-agencies", label: "Other agencies & branches", href: "/timeline/government-other-agencies", groupIds: ["doj", "state", "independent", "executive-legislative"] },
]
