"use client"

import { NAV, SECONDARY_NAV } from "@/config/nav"
import { SITE } from "@/config/site"
import { AppShell } from "@/kit/shell/app-shell"
import { ShortcutsProvider } from "@/kit/shortcuts/shortcuts"
const LINKS = [...NAV.flatMap((group) => group.items), ...SECONDARY_NAV]

function Frame({ children }: { children: React.ReactNode }) {
  return <AppShell config={SITE} badges={{}}>{children}</AppShell>
}

export function ChronicleShell({ children }: { children: React.ReactNode }) {
  return (
    <ShortcutsProvider
      links={LINKS}
      extra={[
        { keys: ["⌘", "B"], label: "Collapse or expand the sidebar" },
        { keys: ["D"], label: "Toggle dark mode" },
        { keys: ["?"], label: "Show these shortcuts" },
      ]}
    >
      <Frame>{children}</Frame>
    </ShortcutsProvider>
  )
}
