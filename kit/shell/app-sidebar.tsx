"use client"

import { ChevronRightIcon, LoaderCircleIcon } from "lucide-react"
import { useEffect, useState } from "react"

import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible"
import { Sidebar, SidebarContent, SidebarFooter, SidebarMenu, SidebarMenuAction, SidebarMenuButton, SidebarMenuItem, SidebarMenuSub, SidebarMenuSubButton, SidebarMenuSubItem, SidebarRail, SidebarTrigger, useSidebar } from "@/components/ui/sidebar"
import { NAV } from "@/config/nav"

import { Link, usePathname } from "../framework"
import { useCustomizer } from "../customizer/customizer-provider"
import { isActive } from "./nav-active"
import type { ShellConfig } from "./types"

export function AppSidebar({ badges: _badges, footer }: { config: ShellConfig; badges: Record<string, number>; footer?: React.ReactNode }) {
  const variant = useCustomizer((state) => state.sidebarVariant)
  const collapsible = useCustomizer((state) => state.sidebarCollapsible)
  const direction = useCustomizer((state) => state.direction)
  const { setOpenMobile, state, isMobile } = useSidebar()
  const pathname = usePathname()
  const links = NAV[0]?.items ?? []
  const [timelineOpen, setTimelineOpen] = useState(() => isActive(pathname, "/timeline"))
  const [pendingHref, setPendingHref] = useState<string | null>(null)

  useEffect(() => {
    if (isActive(pathname, "/timeline")) setTimelineOpen(true)
    setPendingHref(null)
  }, [pathname])

  return (
    <Sidebar variant={variant} collapsible={collapsible} side={direction === "rtl" ? "right" : "left"}>
      <SidebarContent>
        <nav aria-label="Markets" className="flex min-h-0 flex-1 flex-col">
          <div className="flex min-h-0 flex-1 flex-col p-2">
            <div className="relative mb-4 flex h-8 items-center justify-end gap-2 group-data-[collapsible=icon]:justify-center">
              <img src="/talpx.svg" alt="Talpx" className="absolute left-1/2 h-8 w-auto -translate-x-1/2 object-contain group-data-[collapsible=icon]:hidden dark:invert" />
              <SidebarTrigger aria-label="Toggle navigation" />
            </div>
            <SidebarMenu className="gap-1">
              {links.map((link) => {
                const Icon = link.icon
                if (link.items?.length) {
                  const subPages = (
                    <CollapsibleContent>
                      <SidebarMenuSub>
                        {link.items.map((item) => (
                          <SidebarMenuSubItem key={item.href}>
                            <SidebarMenuSubButton
                              isActive={isActive(pathname, item.href)}
                              render={
                                <Link
                                  href={item.href}
                                  onClick={(event) => {
                                    if (
                                      event.button === 0 &&
                                      !event.metaKey &&
                                      !event.ctrlKey &&
                                      !event.shiftKey &&
                                      !event.altKey &&
                                      pathname !== item.href
                                    ) {
                                      setPendingHref(item.href)
                                    }
                                    setOpenMobile(false)
                                  }}
                                />
                              }
                            >
                              <span className="flex min-w-0 flex-1 items-center gap-2">
                                <span className="min-w-0 flex-1 truncate">{item.title}</span>
                                {pendingHref === item.href && (
                                  <LoaderCircleIcon
                                    aria-label={`Loading ${item.title}`}
                                    className="ms-auto size-3.5 shrink-0 animate-spin text-muted-foreground"
                                  />
                                )}
                              </span>
                            </SidebarMenuSubButton>
                          </SidebarMenuSubItem>
                        ))}
                      </SidebarMenuSub>
                    </CollapsibleContent>
                  )

                  if (link.expandOnly && (isMobile || state === "expanded")) {
                    return (
                      <Collapsible key={link.href} open={timelineOpen} onOpenChange={setTimelineOpen} render={<SidebarMenuItem />}>
                        <SidebarMenuButton
                          className="group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:p-0! group-data-[collapsible=icon]:[&>span]:hidden"
                          tooltip={link.title}
                          render={<CollapsibleTrigger />}
                        >
                          {Icon && <Icon />}
                          <span>{link.title}</span>
                          <ChevronRightIcon data-chevron="" className="ms-auto transition-transform duration-200 group-aria-expanded/menu-button:rotate-90 rtl:rotate-180 rtl:group-aria-expanded/menu-button:rotate-90" />
                        </SidebarMenuButton>
                        {subPages}
                      </Collapsible>
                    )
                  }

                  return (
                    <Collapsible key={link.href} open={timelineOpen} onOpenChange={setTimelineOpen} render={<SidebarMenuItem />}>
                      <SidebarMenuButton
                        className="group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:p-0! group-data-[collapsible=icon]:[&>span]:hidden"
                        tooltip={link.title}
                        isActive={isActive(pathname, link.href)}
                        render={<Link href={link.href} onClick={() => { setTimelineOpen(true); setOpenMobile(false) }} />}
                      >
                        {Icon && <Icon />}
                        <span>{link.title}</span>
                      </SidebarMenuButton>
                      <CollapsibleTrigger
                        render={<SidebarMenuAction className="transition-transform duration-200 data-panel-open:rotate-90" aria-label={`Show ${link.title} pages`} />}
                      >
                        <ChevronRightIcon className="rtl:rotate-180" />
                      </CollapsibleTrigger>
                      {subPages}
                    </Collapsible>
                  )
                }
                return (
                  <SidebarMenuItem key={link.href}>
                    <SidebarMenuButton className="group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:p-0! group-data-[collapsible=icon]:[&>span]:hidden" tooltip={link.title} isActive={isActive(pathname, link.href)} render={<Link href={link.href} onClick={() => setOpenMobile(false)} />}>
                      {Icon && <Icon />}
                      <span>{link.title}</span>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                )
              })}
            </SidebarMenu>
          </div>
        </nav>
      </SidebarContent>
      {footer && <SidebarFooter className="mt-auto border-t py-2">{footer}</SidebarFooter>}
      <SidebarRail />
    </Sidebar>
  )
}
