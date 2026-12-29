import { AlertTriangleIcon, BarChart3Icon, CalendarDaysIcon, Clock3Icon, DollarSignIcon, FileTextIcon, Grid2X2Icon, LandmarkIcon, ListPlusIcon, NewspaperIcon, TrendingUpIcon } from "lucide-react"

import type { NavGroup, NavLink } from "@/kit/shell/types"

/** The focused macro workspace navigation. */
export const NAV: NavGroup[] = [
  {
    items: [
      { title: "Market Sessions", href: "/market-sessions", icon: CalendarDaysIcon, shortcut: "m" },
      { title: "Earnings Calendar", href: "/earnings", icon: DollarSignIcon, shortcut: "e" },
      {
        title: "Timeline",
        href: "/timeline",
        icon: Clock3Icon,
        shortcut: "l",
        expandOnly: true,
        items: [
          { title: "Timeline overview", href: "/timeline", icon: Clock3Icon },
          { title: "Government · DoD", href: "/timeline/government-dod", icon: LandmarkIcon },
          { title: "Government · DOE", href: "/timeline/government-doe", icon: LandmarkIcon },
          { title: "Government · Commerce", href: "/timeline/government-doc", icon: LandmarkIcon },
          { title: "Government · HHS", href: "/timeline/government-hhs", icon: LandmarkIcon },
          { title: "Government · Treasury", href: "/timeline/government-treasury", icon: LandmarkIcon },
          { title: "Government · Interior", href: "/timeline/government-doi", icon: LandmarkIcon },
          { title: "Government · DHS", href: "/timeline/government-dhs", icon: LandmarkIcon },
          { title: "Government · DOT", href: "/timeline/government-dot", icon: LandmarkIcon },
          { title: "Government · Other Agencies", href: "/timeline/government-other-agencies", icon: LandmarkIcon },
        ],
      },
      { title: "Bankruptcy Docket", href: "/bankruptcy", icon: AlertTriangleIcon },
      { title: "Treemap", href: "/treemap", icon: Grid2X2Icon, shortcut: "t" },
      { title: "Watchlist", href: "/watchlist", icon: ListPlusIcon, shortcut: "w" },
      { title: "News Feed", href: "/news-feed", icon: NewspaperIcon, shortcut: "n" },
      { title: "News Trends", href: "/news-trends", icon: TrendingUpIcon },
      { title: "SEC Filing", href: "/sec", icon: FileTextIcon, shortcut: "s" },
      { title: "Macro Events", href: "/macro-events", icon: BarChart3Icon, shortcut: "r" },
    ],
  },
]

export const SECONDARY_NAV: NavLink[] = []
