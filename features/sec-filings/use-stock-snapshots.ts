import { useCallback, useRef, useState } from "react"

import type { SecFiling } from "./types"

export type StockSnapshot = Record<string, unknown>

export function useStockSnapshots() {
  const [snapshots, setSnapshots] = useState<Record<string, StockSnapshot>>({})
  const [loadingByTicker, setLoadingByTicker] = useState<Record<string, boolean>>({})
  const [errorsByTicker, setErrorsByTicker] = useState<Record<string, string>>({})
  const pendingTickers = useRef(new Set<string>())
  const snapshotsRef = useRef<Record<string, StockSnapshot>>({})

  const fetchSnapshots = useCallback(async (tickerValues: string[]) => {
    const tickers = [...new Set(tickerValues.map((ticker) => ticker.toUpperCase()))]
      .filter((ticker) => !snapshotsRef.current[ticker] && !pendingTickers.current.has(ticker))
    if (!tickers.length) return

    for (const ticker of tickers) pendingTickers.current.add(ticker)
    setLoadingByTicker((current) => ({ ...current, ...Object.fromEntries(tickers.map((ticker) => [ticker, true])) }))

    for (let index = 0; index < tickers.length; index += 100) {
      const batch = tickers.slice(index, index + 100)
      try {
        const params = new URLSearchParams({ symbols: batch.join(",") })
        const response = await fetch("/api/webull/stock-snapshots?" + params, { cache: "no-store" })
        const payload = await response.json() as { snapshots?: unknown[]; error?: string }
        if (!response.ok || !Array.isArray(payload.snapshots)) {
          throw new Error(payload.error ?? "Could not load Webull stock snapshots.")
        }

        const returnedSnapshots = payload.snapshots.filter(isStockSnapshot)
        const byTicker = Object.fromEntries(returnedSnapshots.map((snapshot) => [String(snapshot.symbol).toUpperCase(), snapshot]))
        snapshotsRef.current = { ...snapshotsRef.current, ...byTicker }
        setSnapshots((current) => ({ ...current, ...byTicker }))
        setErrorsByTicker((current) => {
          const next = { ...current }
          for (const ticker of batch) delete next[ticker]
          return next
        })
      } catch (cause) {
        const message = cause instanceof Error ? cause.message : "Could not load Webull stock snapshots."
        setErrorsByTicker((current) => ({ ...current, ...Object.fromEntries(batch.map((ticker) => [ticker, message])) }))
      } finally {
        for (const ticker of batch) pendingTickers.current.delete(ticker)
        setLoadingByTicker((current) => ({ ...current, ...Object.fromEntries(batch.map((ticker) => [ticker, false])) }))
      }
    }
  }, [])

  const enrichFilings = useCallback((filings: SecFiling[]) => {
    const tickers = [...new Set(filings.flatMap((filing) => filing.tickers).map((ticker) => ticker.toUpperCase()))]
    // Enrich in batches immediately after each SEC form request finishes.
    void fetchSnapshots(tickers)
  }, [fetchSnapshots])

  return { snapshots, loadingByTicker, errorsByTicker, fetchSnapshots, enrichFilings }
}

function isStockSnapshot(value: unknown): value is StockSnapshot {
  return Boolean(value && typeof value === "object" && typeof (value as StockSnapshot).symbol === "string")
}
