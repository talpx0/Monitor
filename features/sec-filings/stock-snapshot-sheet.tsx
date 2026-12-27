import { ActivityIcon, LoaderCircleIcon } from "lucide-react"

import { Button } from "@/components/ui/button"
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet"

import type { StockSnapshot } from "./use-stock-snapshots"

export type StockSnapshotTarget = { ticker: string; companyName: string }

export function StockSnapshotSheet({
  target,
  snapshot,
  loading,
  error,
  onRetry,
  onOpenChange,
}: {
  target: StockSnapshotTarget | null
  snapshot?: StockSnapshot
  loading: boolean
  error?: string
  onRetry: () => void
  onOpenChange: (open: boolean) => void
}) {
  return (
    <Sheet open={Boolean(target)} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="w-full overflow-y-auto sm:max-w-xl">
        {target && (
          <>
            <SheetHeader className="pe-12">
              <SheetTitle>{target.ticker} · Stock snapshot</SheetTitle>
              <SheetDescription>{target.companyName} · Webull market data</SheetDescription>
            </SheetHeader>
            <div className="px-4 pb-6">
              {loading && !snapshot ? (
                <div className="flex items-center gap-2 py-8 text-sm text-muted-foreground">
                  <LoaderCircleIcon className="size-4 animate-spin" />Loading stock snapshot…
                </div>
              ) : error ? (
                <div className="space-y-3 py-4">
                  <p className="text-sm text-destructive">{error}</p>
                  <Button size="sm" variant="outline" onClick={onRetry}>Try again</Button>
                </div>
              ) : snapshot ? (
                <StockSnapshotDetails snapshot={snapshot} />
              ) : null}
            </div>
          </>
        )}
      </SheetContent>
    </Sheet>
  )
}

export function StockSnapshotAction({ onClick, ticker }: { onClick: () => void; ticker: string }) {
  return (
    <Button variant="ghost" size="icon-sm" onClick={onClick} aria-label={`Stock snapshot for ${ticker}`}>
      <ActivityIcon />
    </Button>
  )
}

function StockSnapshotDetails({ snapshot }: { snapshot: StockSnapshot }) {
  const entries = Object.entries(snapshot).filter(([, value]) => value !== null && value !== undefined && value !== "")
  if (!entries.length) return <p className="py-5 text-sm text-muted-foreground">No stock snapshot data was returned.</p>

  return (
    <dl className="grid gap-4 py-4 sm:grid-cols-2">
      {entries.map(([key, value]) => {
        const label = key
          .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
          .replace(/[_-]+/g, " ")
          .replace(/^\w/, (character) => character.toUpperCase())
        const formatted = typeof value === "string" || typeof value === "number" || typeof value === "boolean"
          ? String(value)
          : Array.isArray(value) ? value.map(String).join(", ") : JSON.stringify(value)

        return (
          <div key={key} className="min-w-0 space-y-1">
            <dt className="text-xs font-medium text-muted-foreground">{label}</dt>
            <dd className="wrap-break-word text-sm tabular-nums">{formatted}</dd>
          </div>
        )
      })}
    </dl>
  )
}
