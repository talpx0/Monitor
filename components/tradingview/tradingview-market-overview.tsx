"use client"

import { useEffect, useMemo, useRef } from "react"

export type TradingViewMarketOverviewSection = {
  sectionName: string
  symbols: string[]
}

type TradingViewMarketOverviewProps = {
  sections: TradingViewMarketOverviewSection[]
  className?: string
}

const scriptUrl = "https://widgets.tradingview-widget.com/w/en/tv-market-overview.js"
let scriptPromise: Promise<void> | undefined

/** TradingView's market overview, with sections supplied by the caller. */
export function TradingViewMarketOverview({ sections, className = "block min-h-80 w-full" }: TradingViewMarketOverviewProps) {
  const rootRef = useRef<HTMLDivElement>(null)
  const sectionsJson = useMemo(() => JSON.stringify(sections), [sections])

  useEffect(() => {
    const root = rootRef.current
    if (!root) return

    let cancelled = false
    root.replaceChildren()

    void loadScript().then(() => {
      if (cancelled || !rootRef.current) return
      const widget = document.createElement("tv-market-overview")
      widget.setAttribute("symbol-sectors", sectionsJson)
      widget.setAttribute("time-frame", "1D")
      widget.setAttribute("item-size", "compact")
      widget.setAttribute("transparent", "")
      widget.style.display = "block"
      widget.style.width = "100%"
      rootRef.current.replaceChildren(widget)
    }).catch(() => {
      if (!cancelled && rootRef.current) rootRef.current.replaceChildren()
    })

    return () => {
      cancelled = true
      root.replaceChildren()
    }
  }, [sectionsJson])

  return <div ref={rootRef} className={className} aria-label="TradingView market overview" />
}

function loadScript() {
  if (customElements.get("tv-market-overview")) return Promise.resolve()
  if (scriptPromise) return scriptPromise

  scriptPromise = new Promise<void>((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(`script[src="${scriptUrl}"]`)
    const script = existing ?? document.createElement("script")
    script.type = "module"
    script.src = scriptUrl
    script.addEventListener("load", () => resolve(), { once: true })
    script.addEventListener("error", () => reject(new Error("TradingView market overview failed to load.")), { once: true })
    if (!existing) {
      script.async = true
      document.head.append(script)
    }
  }).catch((error) => {
    scriptPromise = undefined
    throw error
  })

  return scriptPromise
}
