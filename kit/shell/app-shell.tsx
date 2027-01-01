"use client"

import { Separator } from "@/components/ui/separator"
import { SidebarInset, SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar"
import { cn } from "@/lib/utils"
import { useEffect, useState } from "react"

import { usePathname } from "../framework"
import { useCustomizer } from "../customizer/customizer-provider"
import { CustomizerPanel } from "../customizer/customizer-panel"
import { AppSidebar } from "./app-sidebar"
import { ModeToggle } from "./mode-toggle"
import { activeHref } from "./nav-active"
import type { ShellConfig } from "./types"

export interface AppShellProps {
  config: ShellConfig
  badges: Record<string, number>
  /** Panels rendered beside the content, e.g. an assistant side panel. */
  aside?: React.ReactNode
  children: React.ReactNode
}

/**
 * The frame every dashboard page sits in. Sidebar style and content width come
 * from the customizer; navigation comes from `config`.
 */
export function AppShell({ config, badges, aside, children }: AppShellProps) {
  const contentWidth = useCustomizer((state) => state.contentWidth)
  const sidebarOpen = useCustomizer((state) => state.sidebarOpen)
  const customizerHydrated = useCustomizer((state) => state.hydrated)
  const setCustomizer = useCustomizer((state) => state.set)
  const [sidebarTransitionsEnabled, setSidebarTransitionsEnabled] = useState(false)

  useEffect(() => {
    if (!customizerHydrated) return

    // Let the persisted open/collapsed state reach the DOM before enabling the
    // sidebar width transition; otherwise hydration animates from the default.
    const frame = window.requestAnimationFrame(() => setSidebarTransitionsEnabled(true))
    return () => window.cancelAnimationFrame(frame)
  }, [customizerHydrated])

  const pathname = usePathname()
  const links = [...config.nav.flatMap((group) => group.items), ...config.secondary]
  const currentHref = activeHref(pathname, links)
  const currentTitle = currentHref ? findNavTitle(links, currentHref) : null
  const main = (
    <div className={cn("panel-scroll-area flex min-h-0 w-full min-w-0 flex-1 flex-col gap-6 overflow-x-hidden overflow-y-auto bg-page p-4 lg:p-6", contentWidth === "contained" && "mx-auto max-w-7xl")}>
      {children}
    </div>
  )

  const sidebarToolbar = (
    <div className="flex items-center justify-center gap-2">
      <ModeToggle />
      <div className="group-data-[collapsible=icon]:hidden">
        <CustomizerPanel />
      </div>
    </div>
  )
  return (
    <SidebarProvider
      open={sidebarOpen}
      onOpenChange={(open) => {
        document.documentElement.setAttribute("data-sidebar-open", String(open))
        document.cookie = `kit-sidebar-open=${open}; Path=/; Max-Age=31536000; SameSite=Lax`
        setCustomizer({ sidebarOpen: open })
      }}
      className={cn(
        "h-svh max-h-svh overflow-hidden",
        !sidebarTransitionsEnabled && "**:data-[slot=sidebar-gap]:transition-none! **:data-[slot=sidebar-container]:transition-none!"
      )}
    >
        <AppSidebar config={config} badges={badges} footer={sidebarToolbar} />
        {/* min-w-0 lets wide tables scroll inside their card instead of widening the page. */}
        <SidebarInset className="min-h-0 min-w-0 overflow-hidden">
          <header className="relative sticky top-0 z-30 flex h-14 shrink-0 items-center gap-2 border-b bg-background/95 px-4 backdrop-blur supports-backdrop-filter:bg-background/80 md:rounded-t-xl">
            <SidebarTrigger className="-ms-1 md:hidden" aria-label="Toggle navigation" />
            <Separator orientation="vertical" className="me-1 data-vertical:h-4 data-vertical:self-center md:hidden" />
            <div id="app-header-title-slot" className="flex shrink-0 items-center" />
            {pathname !== "/earnings" && <span className="min-w-0 truncate text-sm font-medium">
              {currentTitle ?? config.brand.name}
              {pathname === "/news-trends" && <span className="font-normal text-muted-foreground"> · Lower interval is better</span>}
            </span>}
            <div id="app-header-slot" className="ms-auto flex min-w-0 flex-1 items-center justify-end gap-3" />
          </header>
          {main}
        </SidebarInset>
        {aside}
    </SidebarProvider>
  )
}

function findNavTitle(links: ShellConfig["nav"][number]["items"], href: string): string | null {
  for (const link of links) {
    if (link.href === href) return link.title
    if (link.items) {
      const nestedTitle = findNavTitle(link.items, href)
      if (nestedTitle) return nestedTitle
    }
  }
  return null
}
