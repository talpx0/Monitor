"use client"

import { RefreshCwIcon } from "lucide-react"
import { useCallback, useEffect, useMemo, useRef, useState } from "react"

import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { resolveTradingViewSymbol } from "@/components/tradingview/ticker-exchanges"
import { ScrollArea, ScrollBar } from "@/components/ui/scroll-area"
import {
  TradingViewMarketOverview,
  type TradingViewMarketOverviewSection,
} from "@/components/tradingview/tradingview-market-overview"

import { averageReturn, type WatchlistResponse, type WatchlistStock } from "./types"

type WatchlistSection = TradingViewMarketOverviewSection & { stocks: WatchlistStock[] }

export function WatchlistPage() {
  const [data, setData] = useState<WatchlistResponse | null>(null)
  const hasDataRef = useRef(false)
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [error, setError] = useState("")
  const [subsectorByGroup, setSubsectorByGroup] = useState<
    Record<string, string>
  >({})

  const refresh = useCallback(async () => {
    setRefreshing(hasDataRef.current)
    setError("")
    try {
      const response = await fetch("/api/watchlist", { cache: "no-store" })
      const next = (await response.json()) as WatchlistResponse
      if (!response.ok)
        throw new Error(next.error || "Unable to load the watchlist.")
      hasDataRef.current = true
      setData(next)
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "Unable to load the watchlist."
      )
    } finally {
      setLoading(false)
      setRefreshing(false)
    }
  }, [])

  useEffect(() => {
    void refresh()
  }, [refresh])

  const watchlistGroups = useMemo(
    () =>
      (data?.categories ?? []).map((category) => ({
        name: category.name,
        sections: category.subcategories.map(
          (subcategory): WatchlistSection => ({
            sectionName: subcategory.name,
            stocks: subcategory.stocks,
            symbols: [
              ...new Set(
                subcategory.stocks
                  .map((stock) =>
                    resolveTradingViewSymbol(stock.ticker, stock.exchange)
                  )
                  .filter(Boolean)
              ),
            ],
          })
        ),
      })),
    [data]
  )

  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-3 overflow-hidden">
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <Button
        variant="outline"
        size="icon-sm"
        onClick={() => void refresh()}
        disabled={refreshing}
        aria-label={refreshing ? "Refreshing watchlist" : "Refresh watchlist"}
        title={refreshing ? "Refreshing watchlist" : "Refresh watchlist"}
        className="fixed right-4 top-4 z-50 bg-background shadow-lg"
      >
        <RefreshCwIcon className={refreshing ? "animate-spin" : ""} />
      </Button>
      {loading && !data ? (
        <div className="grid min-h-48 place-items-center text-sm text-muted-foreground">
          Loading watchlist groups…
        </div>
      ) : watchlistGroups.length > 0 ? (
        <ScrollArea
          aria-label="Watchlist groups"
          className="h-[calc(100dvh-4rem)] min-h-0 min-w-0 *:data-[orientation=vertical]:hidden"
        >
          <div className="flex h-full w-max items-stretch gap-4">
            {watchlistGroups.map((group) => (
              <WatchlistGroupCard
                key={group.name}
                name={group.name}
                sections={group.sections}
                selectedSection={subsectorByGroup[group.name]}
                onSelectSection={(sectionName) =>
                  setSubsectorByGroup((current) => ({
                    ...current,
                    [group.name]: sectionName,
                  }))
                }
              />
            ))}
          </div>
          <ScrollBar orientation="horizontal" />
        </ScrollArea>
      ) : (
        <div className="grid min-h-48 place-items-center text-sm text-muted-foreground">
          No watchlist groups found.
        </div>
      )}
    </div>
  )
}

function WatchlistGroupCard({
  name,
  sections,
  selectedSection,
  onSelectSection,
}: {
  name: string
  sections: WatchlistSection[]
  selectedSection?: string
  onSelectSection: (sectionName: string) => void
}) {
  const activeSection =
    sections.find((section) => section.sectionName === selectedSection) ??
    sections[0]

  return (
    <Card className="flex h-full w-[min(88vw,360px)] shrink-0 flex-col overflow-hidden">
      <CardHeader className="shrink-0 pb-2">
        <CardTitle className="text-base">{name}</CardTitle>
      </CardHeader>
      <CardContent className="flex min-h-0 min-w-0 flex-1 flex-col space-y-1.5 overflow-hidden px-2 pb-2">
        {sections.length > 0 ? (
          <>
            <div
              aria-label={`${name} watchlists`}
              className="flex min-w-0 flex-wrap gap-1 overflow-hidden pb-1"
            >
              {sections.map((section) => {
                const sectionAverageReturn = averageReturn(section.stocks)
                return <Button
                  key={section.sectionName}
                  type="button"
                  size="sm"
                  variant={
                    section.sectionName === activeSection?.sectionName
                      ? "secondary"
                      : "ghost"
                  }
                  aria-pressed={
                    section.sectionName === activeSection?.sectionName
                  }
                  className="h-auto min-h-6 max-w-full gap-1 whitespace-normal px-1.5 py-0.5 text-left text-[10px]"
                  onClick={() => onSelectSection(section.sectionName)}
                >
                  <span>{section.sectionName}</span>
                  <span className={`font-mono text-[11px] tabular-nums ${sectionAverageReturn == null ? "text-muted-foreground" : sectionAverageReturn > 0 ? "text-success" : sectionAverageReturn < 0 ? "text-destructive" : "text-muted-foreground"}`}>
                    {sectionAverageReturn == null ? "—" : `${sectionAverageReturn > 0 ? "+" : ""}${sectionAverageReturn.toFixed(2)}%`}
                  </span>
                </Button>
              })}
            </div>
            {activeSection?.symbols.length ? (
              <TradingViewMarketOverview
                key={`${name}-${activeSection.sectionName}`}
                sections={[{ sectionName: activeSection.sectionName, symbols: activeSection.symbols }]}
                className="min-h-0 min-w-0 flex-1"
              />
            ) : (
              <div className="grid min-h-0 flex-1 place-items-center text-xs text-muted-foreground">
                No tickers in this watchlist.
              </div>
            )}
          </>
        ) : (
          <div className="grid min-h-0 flex-1 place-items-center text-xs text-muted-foreground">
            No subsectors or tickers in this watchlist group.
          </div>
        )}
      </CardContent>
    </Card>
  )
}

