"use client"

import { RefreshCwIcon } from "lucide-react"
import { useCallback, useEffect, useMemo, useRef, useState } from "react"

import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { resolveTradingViewSymbol } from "@/components/tradingview/ticker-exchanges"
import {
  TradingViewMarketOverview,
  type TradingViewMarketOverviewSection,
} from "@/components/tradingview/tradingview-market-overview"

import type { WatchlistResponse, WatchlistStock } from "./types"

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
      <div className="flex justify-end">
        <Button
          variant="outline"
          size="sm"
          onClick={() => void refresh()}
          disabled={refreshing}
        >
          <RefreshCwIcon className={refreshing ? "animate-spin" : ""} />
          Refresh
        </Button>
      </div>
      {loading && !data ? (
        <div className="grid min-h-48 place-items-center text-sm text-muted-foreground">
          Loading watchlist groups…
        </div>
      ) : watchlistGroups.length > 0 ? (
        <div
          aria-label="Watchlist groups"
          className="min-h-0 min-w-0 overflow-x-auto overflow-y-hidden overscroll-x-contain pb-1"
        >
          <div className="flex w-max items-stretch gap-4">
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
        </div>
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
    <Card className="w-[min(88vw,360px)] shrink-0 overflow-hidden">
      <CardHeader className="pb-3">
        <CardTitle>{name}</CardTitle>
      </CardHeader>
      <CardContent className="min-w-0 space-y-2 px-2 pb-2">
        {sections.length > 0 ? (
          <>
            <div
              aria-label={`${name} watchlists`}
              className="flex min-w-0 flex-wrap gap-1 pb-1"
            >
              {sections.map((section) => {
                const averageReturn = averageDailyReturn(section.stocks)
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
                  className="h-auto min-h-8 max-w-full gap-1.5 whitespace-normal px-2 py-1 text-left text-xs"
                  onClick={() => onSelectSection(section.sectionName)}
                >
                  <span>{section.sectionName}</span>
                  <span className={`font-mono text-[11px] tabular-nums ${averageReturn == null ? "text-muted-foreground" : averageReturn > 0 ? "text-success" : averageReturn < 0 ? "text-destructive" : "text-muted-foreground"}`}>
                    {averageReturn == null ? "—" : `${averageReturn > 0 ? "+" : ""}${averageReturn.toFixed(2)}%`}
                  </span>
                </Button>
              })}
            </div>
            {activeSection?.symbols.length ? (
              <TradingViewMarketOverview
                key={`${name}-${activeSection.sectionName}`}
                sections={[{ sectionName: activeSection.sectionName, symbols: activeSection.symbols }]}
                className="block h-[min(58vh,560px)] min-h-[min(360px,48vh)] w-full"
              />
            ) : (
              <div className="grid h-[min(58vh,560px)] min-h-[min(360px,48vh)] place-items-center text-sm text-muted-foreground">
                No tickers in this watchlist.
              </div>
            )}
          </>
        ) : (
          <div className="grid h-[min(58vh,560px)] min-h-[min(360px,48vh)] place-items-center text-sm text-muted-foreground">
            No subsectors or tickers in this watchlist group.
          </div>
        )}
      </CardContent>
    </Card>
  )
}

function averageDailyReturn(stocks: WatchlistStock[]) {
  const returns = stocks
    .map((stock) => stock.changes["1D"])
    .filter((value): value is number => value != null && Number.isFinite(value))
  return returns.length
    ? returns.reduce((total, value) => total + value, 0) / returns.length
    : null
}
