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
        className="h-[min(70vh,480px)] max-h-[calc(100vh-2rem)] w-[min(680px,calc(100vw-2rem))] max-w-[calc(100vw-2rem)] overflow-hidden rounded-xl border-0 bg-popover p-0 shadow-none ring-0"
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
      className={className ?? "grid h-full min-h-0 min-w-0 grid-cols-1 grid-rows-2 gap-2 overflow-hidden rounded-xl bg-transparent p-2 md:grid-cols-[minmax(0,1fr)_280px] md:grid-rows-1"}
    />
  )
}
