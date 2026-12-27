import { AlertTriangleIcon, BarChart3Icon, CalendarDaysIcon, Clock3Icon, DollarSignIcon, FileTextIcon, Grid2X2Icon, InboxIcon, LandmarkIcon, ListPlusIcon, NewspaperIcon, TrendingUpIcon } from "lucide-react"

import type { NavGroup, NavLink } from "@/kit/shell/types"

/** The focused macro workspace navigation. */
export const NAV: NavGroup[] = [
  {
    items: [
      {
        title: "Timeline",
        href: "/timeline",
        icon: Clock3Icon,
        shortcut: "l",
        items: [
          { title: "Government Catalysts", href: "/timeline/government-catalysts", icon: LandmarkIcon },
        ],
      },
      { title: "Market Sessions", href: "/market-sessions", icon: CalendarDaysIcon, shortcut: "m" },
      { title: "Earnings", href: "/earnings", icon: DollarSignIcon, shortcut: "e" },
      { title: "Bankruptcy", href: "/bankruptcy", icon: AlertTriangleIcon },
      { title: "Treemap", href: "/treemap", icon: Grid2X2Icon, shortcut: "t" },
      { title: "Watchlist", href: "/watchlist", icon: ListPlusIcon, shortcut: "w" },
      { title: "News Feed", href: "/news-feed", icon: NewspaperIcon, shortcut: "n" },
      { title: "News Trends", href: "/news-trends", icon: TrendingUpIcon },
      { title: "SEC Filing", href: "/sec", icon: FileTextIcon, shortcut: "s" },
      { title: "Gmail", href: "/gmail", icon: InboxIcon },
      { title: "Macro Events", href: "/macro-events", icon: BarChart3Icon, shortcut: "r" },
    ],
  },
]

export const SECONDARY_NAV: NavLink[] = []
