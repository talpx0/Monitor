"use client"

import { Sidebar, SidebarContent, SidebarMenu, SidebarMenuButton, SidebarMenuItem, SidebarRail } from "@/components/ui/sidebar"
import { NAV } from "@/config/nav"

import { Link, usePathname } from "../framework"
import { useCustomizer } from "../customizer/customizer-provider"
import { isActive } from "./nav-active"
import type { ShellConfig } from "./types"

export function AppSidebar({ badges: _badges }: { config: ShellConfig; badges: Record<string, number> }) {
  const variant = useCustomizer((state) => state.sidebarVariant)
  const collapsible = useCustomizer((state) => state.sidebarCollapsible)
  const direction = useCustomizer((state) => state.direction)
  const pathname = usePathname()
  const links = NAV[0]?.items ?? []

  return (
    <Sidebar variant={variant} collapsible={collapsible} side={direction === "rtl" ? "right" : "left"}>
      <SidebarContent>
        <nav aria-label="Markets" className="flex min-h-0 flex-1 flex-col">
          <div className="flex min-h-0 flex-1 flex-col p-2">
            <SidebarMenu className="gap-1">
              {links.map((link) => {
                const Icon = link.icon
                return (
                  <SidebarMenuItem key={link.href}>
                    <SidebarMenuButton className="group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:p-0! group-data-[collapsible=icon]:[&>span]:hidden" size="lg" tooltip={link.title} isActive={isActive(pathname, link.href)} render={<Link href={link.href} />}>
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
      <SidebarRail />
    </Sidebar>
  )
}
