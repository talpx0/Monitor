"use client"

import { MenuIcon } from "lucide-react"
import { useEffect, useLayoutEffect, useState } from "react"

import { Button } from "@/components/ui/button"
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet"
import { Separator } from "@/components/ui/separator"
import { SidebarInset, SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar"
import { cn } from "@/lib/utils"

import { Link, usePathname } from "../framework"
import { useCustomizer } from "../customizer/customizer-provider"
import { CustomizerPanel } from "../customizer/customizer-panel"
import { AppSidebar } from "./app-sidebar"
import { ModeToggle } from "./mode-toggle"
import { TopNav } from "./top-nav"
import { activeHref } from "./nav-active"
import type { ShellConfig } from "./types"

export interface AppShellProps {
  config: ShellConfig
  badges: Record<string, number>
  /** Panels rendered beside the content, e.g. an assistant side panel. */
  aside?: React.ReactNode
  children: React.ReactNode
}

function TodayDateLabel() {
  const [today, setToday] = useState<{ label: string; dateTime: string } | null>(null)

  useEffect(() => {
    const update = () => {
      const now = new Date()
      const dateTime = [
        now.getFullYear(),
        String(now.getMonth() + 1).padStart(2, "0"),
        String(now.getDate()).padStart(2, "0"),
      ].join("-")
      setToday({
        label: new Intl.DateTimeFormat(undefined, {
          weekday: "long",
          month: "long",
          day: "numeric",
        }).format(now),
        dateTime,
      })
    }

    update()
    const interval = window.setInterval(update, 60_000)
    return () => window.clearInterval(interval)
  }, [])

  if (!today) return null
  return <time dateTime={today.dateTime} className="text-muted-foreground hidden px-2 text-sm whitespace-nowrap sm:inline">{today.label}</time>
}

/**
 * The frame every dashboard page sits in. Layout, sidebar style and content
 * width come from the customizer; navigation comes from `config`.
 */
export function AppShell({ config, badges, aside, children }: AppShellProps) {
  const layout = useCustomizer((state) => state.layout)
  const customizerHydrated = useCustomizer((state) => state.hydrated)
  const contentWidth = useCustomizer((state) => state.contentWidth)
  const sidebarOpen = useCustomizer((state) => state.sidebarOpen)
  const setCustomizer = useCustomizer((state) => state.set)
  const pathname = usePathname()
  const Brand = config.brand.logo
  const links = [...config.nav.flatMap((group) => group.items), ...config.secondary]
  const currentHref = activeHref(pathname, links)
  const currentTitle = currentHref ? findNavTitle(links, currentHref) : null
  // The shell stays mounted across routes, so the mobile menu closes itself when a link is followed.
  const [menuOpen, setMenuOpen] = useState(false)

  useLayoutEffect(() => {
    if (!customizerHydrated) return
    document.documentElement.removeAttribute("data-kit-layout-pending")
    document.getElementById("kit-customizer-layout-boot")?.remove()
  }, [customizerHydrated, layout])

  // The sidebar layout's SidebarInset is already the page's <main>, so the content there is a <div>.
  const Content = layout === "top" ? "main" : "div"
  const main = (
    <Content className={cn("flex w-full min-w-0 flex-1 flex-col gap-6 bg-page p-4 md:p-6", contentWidth === "contained" && "mx-auto max-w-7xl")}>
      {children}
    </Content>
  )

  const toolbar = (
    <div className="ms-auto flex items-center gap-1">
      <TodayDateLabel />
      <ModeToggle />
      <CustomizerPanel />
    </div>
  )
  const sidebarToolbar = (
    <div className="flex items-center justify-center gap-1 group-data-[collapsible=icon]:flex-col group-data-[collapsible=icon]:gap-1">
      <ModeToggle compact />
      <CustomizerPanel compact />
    </div>
  )

  if (layout === "top") {
    return (
      <div data-app-shell className="flex min-h-svh flex-col">
          <header className="sticky top-0 z-30 flex h-14 items-center gap-3 border-b bg-background/95 px-4 backdrop-blur supports-backdrop-filter:bg-background/80 md:px-6">
            <Sheet open={menuOpen} onOpenChange={setMenuOpen}>
              <SheetTrigger render={<Button variant="ghost" size="icon" className="lg:hidden" aria-label="Open navigation" />}>
                <MenuIcon />
              </SheetTrigger>
              <SheetContent side="left" className="w-72">
                <SheetHeader>
                  <SheetTitle>{config.brand.name}</SheetTitle>
                </SheetHeader>
                <nav className="flex flex-col gap-1 px-2">
                  {links.map((link) => (
                    <Button key={link.href} variant="ghost" className="justify-start" nativeButton={false} render={<Link href={link.href} onClick={() => setMenuOpen(false)} />}>
                      {link.icon && <link.icon data-icon="inline-start" />}
                      {link.title}
                    </Button>
                  ))}
                </nav>
              </SheetContent>
            </Sheet>
            <Link href="/" className="flex items-center gap-2 font-medium">
              <Brand className="size-7" />
              <span className="sr-only sm:not-sr-only">{config.brand.name}</span>
            </Link>
            <TopNav groups={config.nav} />
            {toolbar}
          </header>
          <div className={cn("flex w-full min-w-0 flex-1 flex-col", contentWidth === "contained" && "mx-auto max-w-7xl")}>
            {main}
          </div>
          {aside}
      </div>
    )
  }

  return (
    <SidebarProvider
      open={sidebarOpen}
      onOpenChange={(open) => setCustomizer({ sidebarOpen: open })}
      data-app-shell
    >
        <AppSidebar config={config} badges={badges} footer={sidebarToolbar} />
        {/* min-w-0 lets wide tables scroll inside their card instead of widening the page. */}
        <SidebarInset className="min-w-0">
          <header className="sticky top-0 z-30 flex h-14 shrink-0 items-center gap-2 border-b bg-background/95 px-4 backdrop-blur supports-backdrop-filter:bg-background/80 md:rounded-t-xl">
            <SidebarTrigger className="-ms-1" aria-label="Toggle navigation" />
            <Separator orientation="vertical" className="me-1 data-vertical:h-4 data-vertical:self-center" />
            <span className="min-w-0 truncate text-sm font-medium">{currentTitle ?? config.brand.name}</span>
            {toolbar}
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
