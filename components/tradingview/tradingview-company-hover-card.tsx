"use client"

import type { ReactNode } from "react"
import { useTheme } from "next-themes"

import { HoverCard, HoverCardContent, HoverCardTrigger } from "@/components/ui/hover-card"

import { tradingViewSymbolUrl } from "./ticker-exchanges"
import { TradingViewCompanyWidgets } from "./tradingview-company-widgets"

type TradingViewTheme = "light" | "dark"

type TradingViewCompanyHoverCardProps = {
  ticker: string
  exchange?: string | null
  children?: ReactNode
  theme?: TradingViewTheme
  triggerClassName?: string
}

export function TradingViewCompanyHoverCard({
  ticker,
  exchange,
  children,
  theme: themeOverride,
  triggerClassName = "font-semibold text-primary underline-offset-4 hover:underline",
}: TradingViewCompanyHoverCardProps) {
  const { resolvedTheme } = useTheme()
  const theme = themeOverride ?? (resolvedTheme === "light" ? "light" : "dark")
  const backgroundColor = theme === "dark" ? "#131313" : "#ffffff"

  return (
    <HoverCard>
      <HoverCardTrigger
        href={tradingViewSymbolUrl(ticker, exchange)}
        target="_blank"
        rel="noreferrer"
        delay={250}
        closeDelay={200}
        className={triggerClassName}
      >
        {children ?? ticker}
      </HoverCardTrigger>
      <HoverCardContent
        side="right"
        align="start"
        style={{ backgroundColor }}
        className="h-[min(80vh,720px)] max-h-[min(80vh,720px)] w-[min(940px,calc(100vw-2rem))] max-w-[calc(100vw-2rem)] overflow-y-auto overflow-x-visible rounded-xl border-0 bg-popover p-0 shadow-none ring-0"
      >
        <TradingViewCompanyCard ticker={ticker} exchange={exchange} theme={theme} />
      </HoverCardContent>
    </HoverCard>
  )
}

type TradingViewCompanyCardProps = {
  ticker: string
  exchange?: string | null
  theme?: TradingViewTheme
  className?: string
}

export function TradingViewCompanyCard({ ticker, exchange, theme: themeOverride, className }: TradingViewCompanyCardProps) {
  const { resolvedTheme } = useTheme()
  const theme = themeOverride ?? (resolvedTheme === "light" ? "light" : "dark")

  return (
    <TradingViewCompanyWidgets
      key={`${ticker}-${exchange ?? ""}-${theme}`}
      ticker={ticker}
      exchange={exchange}
      theme={theme}
      className={className ?? "grid h-full min-h-0 grid-cols-1 gap-2 rounded-xl bg-popover p-2 md:grid-cols-[minmax(0,1fr)_300px] md:grid-rows-[280px_minmax(340px,1fr)]"}
    />
  )
}
