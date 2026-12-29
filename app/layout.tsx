import type { Metadata, Viewport } from "next"
import { cookies } from "next/headers"
import { Hanken_Grotesk, JetBrains_Mono } from "next/font/google"
import { NuqsAdapter } from "nuqs/adapters/next/app"

import "./globals.css"
import { AppDataProvider } from "@/components/data-provider"
import { ThemeProvider } from "@/components/theme-provider"
import { Toaster } from "@/components/ui/toast"
import { TooltipProvider } from "@/components/ui/tooltip"
import { THEME } from "@/config/theme"
import { CustomizerProvider } from "@/kit/customizer/customizer-provider"
import { CustomizerScript } from "@/kit/customizer/customizer-script"
import type { SidebarCollapsible, SidebarVariant } from "@/kit/customizer/settings"
import { QueryProvider } from "@/kit/data/query-provider"
import { cn } from "@/lib/utils"

const hanken = Hanken_Grotesk({ subsets: ["latin"], variable: "--font-hanken" })
const mono = JetBrains_Mono({ subsets: ["latin"], weight: ["400", "500", "600"], variable: "--font-mono" })

const isDemo = process.env.DEMO_BUILD === "1"

export const metadata: Metadata = {
  title: { default: "Chronicle", template: "%s · Chronicle" },
  description: "Chronicle, a free admin dashboard built with shadcn/ui, Base UI and Next.js.",
  // The public demo must never compete with the template's page on shadcnstore.com.
  robots: isDemo ? { index: false, follow: true } : undefined,
}

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f4f6f9" },
    { media: "(prefers-color-scheme: dark)", color: "#10141c" },
  ],
}

export default async function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const cookieStore = await cookies()
  const sidebarOpen = cookieStore.get("kit-sidebar-open")?.value
  const savedVariant = cookieStore.get("kit-sidebar-variant")?.value
  const savedCollapsible = cookieStore.get("kit-sidebar-collapsible")?.value
  const sidebarVariant: SidebarVariant | undefined = savedVariant === "sidebar" || savedVariant === "inset" || savedVariant === "floating"
    ? savedVariant
    : undefined
  const sidebarCollapsible: SidebarCollapsible | undefined = savedCollapsible === "offcanvas" || savedCollapsible === "icon"
    ? savedCollapsible
    : undefined
  const theme = {
    ...THEME,
    defaults: {
      ...THEME.defaults,
      ...(sidebarOpen === "true" || sidebarOpen === "false" ? { sidebarOpen: sidebarOpen === "true" } : {}),
      ...(sidebarVariant ? { sidebarVariant } : {}),
      ...(sidebarCollapsible ? { sidebarCollapsible } : {}),
    },
  }

  return (
    <html lang="en" suppressHydrationWarning style={{ backgroundColor: "var(--background)" }} className={cn("antialiased", hanken.variable, mono.variable, "font-sans")}>
      <head>
        <CustomizerScript theme={theme} />
      </head>
      <body>
        <ThemeProvider defaultTheme="light">
          <NuqsAdapter>
            <QueryProvider>
              <AppDataProvider>
                <CustomizerProvider theme={theme}>
                  <TooltipProvider>
                    <Toaster>
                      {children}
                    </Toaster>
                  </TooltipProvider>
                </CustomizerProvider>
              </AppDataProvider>
            </QueryProvider>
          </NuqsAdapter>
        </ThemeProvider>
      </body>
    </html>
  )
}
