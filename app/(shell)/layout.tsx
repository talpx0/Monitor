import { cookies } from "next/headers"

import { ChronicleShell } from "@/features/shell/chronicle-shell"

export default async function ShellLayout({ children }: { children: React.ReactNode }) {
  const cookieStore = await cookies()
  const savedSidebarState = cookieStore.get("sidebar_state")?.value
  const defaultSidebarOpen = savedSidebarState === undefined ? false : savedSidebarState === "true"

  return <ChronicleShell defaultSidebarOpen={defaultSidebarOpen}>{children}</ChronicleShell>
}
