"use client"

import { useEffect, useRef } from "react"
import { Card, CardContent } from "@/components/ui/card"

const scriptUrl = "https://vunelix.com/assets/bundles/js/widgets/calendars/vunelix-economic-calendar.js"

const customCss = `
  .screener-main-content.dividends-calendar-wrapper,
  .dividends-calendar-wrapper .container-xxl,
  .dividends-calendar-wrapper .data-controls,
  .dividends-calendar-wrapper .fx-table-scroll-shadow,
  .dividends-calendar-wrapper .screener-table-container,
  .dividends-calendar-wrapper .table-responsive,
  .dividends-calendar-wrapper table,
  .dividends-calendar-wrapper thead,
  .dividends-calendar-wrapper tbody,
  .dividends-calendar-wrapper tr,
  .dividends-calendar-wrapper th,
  .dividends-calendar-wrapper td {
    background: var(--economic-calendar-card) !important;
    background-color: var(--economic-calendar-card) !important;
    color: var(--economic-calendar-foreground);
  }

  .dividends-calendar-wrapper {
    height: 100% !important;
    max-height: 100% !important;
    overflow-y: auto !important;
    color: var(--economic-calendar-foreground) !important;
    scrollbar-width: thin;
    scrollbar-color: color-mix(in oklab, var(--muted-foreground, #888) 45%, transparent) transparent;
  }

  .dividends-calendar-wrapper > .container-xxl {
    padding-right: 0 !important;
  }

  .dividends-calendar-wrapper::-webkit-scrollbar { width: 3px; }
  .dividends-calendar-wrapper::-webkit-scrollbar-track { background: transparent; }
  .dividends-calendar-wrapper::-webkit-scrollbar-thumb {
    border-radius: 9999px;
    background-color: color-mix(in oklab, var(--muted-foreground, #888) 45%, transparent);
  }
  .dividends-calendar-wrapper::-webkit-scrollbar-thumb:hover {
    background-color: color-mix(in oklab, var(--muted-foreground, #888) 70%, transparent);
  }
`

let widgetScriptPromise: Promise<void> | undefined

function loadWidgetScript() {
  if (!widgetScriptPromise) {
    widgetScriptPromise = new Promise<void>((resolve, reject) => {
      if (customElements.get("vunelix-economic-calendar")) {
        resolve()
        return
      }

      const existing = document.querySelector<HTMLScriptElement>(
        `script[src="${scriptUrl}"]`
      )
      if (existing) {
        existing.addEventListener("load", () => resolve(), { once: true })
        existing.addEventListener("error", () => reject(new Error("Vunelix economic calendar failed to load.")), { once: true })
        return
      }

      const script = document.createElement("script")
      script.type = "module"
      script.src = scriptUrl
      script.addEventListener("load", () => resolve(), { once: true })
      script.addEventListener("error", () => reject(new Error("Vunelix economic calendar failed to load.")), { once: true })
      document.head.append(script)
    })
  }

  return widgetScriptPromise
}

export function EconomicCalendarWidget() {
  const rootRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const root = rootRef.current
    if (!root) return

    const widget = document.createElement("vunelix-economic-calendar")
    widget.setAttribute("data-countries", "US")
    widget.setAttribute("data-default-range", "today")
    widget.setAttribute("data-transparent-bg", "true")
    widget.setAttribute("data-bg-color", "var(--card),var(--card)")
    widget.setAttribute("data-custom-css", customCss)
    widget.className = "panel-scroll-area block h-full w-full overflow-x-hidden overflow-y-auto"
    widget.style.setProperty("background-color", "var(--card)")
    widget.style.setProperty("--economic-calendar-card", "var(--card)")
    widget.style.setProperty("--economic-calendar-muted", "var(--muted)")
    widget.style.setProperty("--economic-calendar-foreground", "var(--foreground)")
    widget.style.setProperty("--economic-calendar-border", "var(--border)")

    let attribution: HTMLElement | null = null
    const moveAttributionToHeader = () => {
      const widgetCredit = root.querySelector<HTMLElement>(".vnx-credit")
      const headerSlot = document.getElementById("app-header-slot")
      if (!widgetCredit || !headerSlot) return

      widgetCredit.style.setProperty("position", "static", "important")
      widgetCredit.style.setProperty("margin", "0", "important")
      widgetCredit.style.setProperty("padding", "0", "important")
      widgetCredit.style.setProperty("font-size", "10px", "important")
      widgetCredit.style.setProperty("line-height", "1.25", "important")
      widgetCredit.querySelector("a")?.style.setProperty("font-size", "10px", "important")
      widgetCredit.dataset.marketSessionsAttribution = "true"
      headerSlot.append(widgetCredit)
      attribution = headerSlot.querySelector<HTMLElement>("[data-market-sessions-attribution]")
    }

    const attributionObserver = new MutationObserver(moveAttributionToHeader)
    attributionObserver.observe(root, { childList: true, subtree: true })
    root.replaceChildren(widget)
    moveAttributionToHeader()

    void loadWidgetScript().catch(() => root.replaceChildren())

    return () => {
      attributionObserver.disconnect()
      attribution?.remove()
      root.replaceChildren()
    }
  }, [])

  return (
    <Card className="h-[calc(100dvh-7rem)] min-h-128 shrink-0 gap-0 overflow-hidden bg-card py-0">
      <CardContent className="h-full min-h-0 p-0">
        <div ref={rootRef} className="h-full min-h-0" />
      </CardContent>
    </Card>
  )
}
