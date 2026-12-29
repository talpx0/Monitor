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

export type GovernmentSourceGroup = (typeof governmentSourceCatalog.groups)[number]

export interface GovernmentPageDefinition {
  slug: string
  label: string
  href: string
  groups: GovernmentSourceGroup[]
}

export const governmentPages: GovernmentPageDefinition[] = [
  { slug: "government-dod", label: "Department of Defense", href: "/timeline/government-dod", groups: [defense] },
  { slug: "government-doe", label: "Department of Energy", href: "/timeline/government-doe", groups: [energy] },
  { slug: "government-doc", label: "Department of Commerce", href: "/timeline/government-doc", groups: [commerce] },
  { slug: "government-hhs", label: "Health and Human Services", href: "/timeline/government-hhs", groups: [health] },
  { slug: "government-treasury", label: "Department of the Treasury", href: "/timeline/government-treasury", groups: [treasury] },
  { slug: "government-doi", label: "Department of the Interior", href: "/timeline/government-doi", groups: [interior] },
  { slug: "government-dhs", label: "Department of Homeland Security", href: "/timeline/government-dhs", groups: [homelandSecurity] },
  { slug: "government-dot", label: "Department of Transportation", href: "/timeline/government-dot", groups: [transportation] },
  { slug: "government-other-agencies", label: "Other agencies & branches", href: "/timeline/government-other-agencies", groups: otherAgencies },
]
