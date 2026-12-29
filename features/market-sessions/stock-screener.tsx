"use client"

import { useEffect, useRef } from "react"

const widgetScriptUrl = "https://vunelix.com/assets/bundles/js/widgets/screener/vunelix-stock-screener.js"
const filterControlCss = `
  .dropdown-select:not(.screener-setting) > .select-trigger {
    color: var(--market-screener-foreground) !important;
    background-color: var(--market-screener-card) !important;
    border: 1px solid var(--market-screener-border) !important;
    border-radius: 9999px !important;
    padding: 0.5rem 0.75rem !important;
    height: 2.5rem !important;
    font-size: var(--text-base, 0.875rem) !important;
    font-weight: var(--font-medium, 500) !important;
    gap: 0.5rem !important;
    transition: color 150ms ease, background-color 150ms ease, border-color 150ms ease, box-shadow 150ms ease !important;
  }

  .dropdown-select:not(.screener-setting) > .select-trigger:hover,
  .dropdown-select:not(.screener-setting) > .select-trigger[aria-expanded="true"],
  .dropdown-select:not(.screener-setting) > .select-trigger.active {
    color: var(--market-screener-foreground) !important;
    background-color: var(--market-screener-muted) !important;
    border-color: var(--market-screener-border) !important;
  }

  .dropdown-select:not(.screener-setting) > .select-trigger:focus-visible {
    border-color: var(--market-screener-ring) !important;
    outline: none !important;
    box-shadow: 0 0 0 3px color-mix(in oklab, var(--market-screener-ring) 50%, transparent) !important;
  }

  .screener-row:hover,
  .screener-row:hover > td {
    background-color: var(--market-screener-muted) !important;
  }
`
let widgetScriptPromise: Promise<void> | undefined

export function StockScreener() {
  const rootRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const root = rootRef.current
    if (!root) return

    const screener = document.createElement("vunelix-stock-screener")
    screener.setAttribute("data-bg-color", "var(--card),var(--card)")
    screener.setAttribute("data-enable-storage", "true")
    screener.setAttribute("data-loading-el", "#stock-screener-loading")
    screener.setAttribute("data-custom-css", filterControlCss)
    screener.style.setProperty("--market-screener-card", "var(--card)")
    screener.style.setProperty("--market-screener-muted", "var(--muted)")
    screener.style.setProperty("--market-screener-foreground", "var(--foreground)")
    screener.style.setProperty("--market-screener-border", "var(--border)")
    screener.style.setProperty("--market-screener-ring", "var(--ring)")
    screener.style.display = "block"
    screener.style.width = "100%"
    screener.style.height = "auto"
    screener.style.minHeight = "48rem"
    screener.style.backgroundColor = "var(--card)"
    root.style.position = "relative"

    const loading = document.createElement("div")
    loading.id = "stock-screener-loading"
    loading.className = "absolute inset-0 z-10 flex items-center justify-center rounded-md bg-card"
    loading.setAttribute("role", "status")
    loading.setAttribute("aria-label", "Loading stock screener")

    const spinner = document.createElement("span")
    spinner.className = "size-8 animate-spin rounded-full border-2 border-muted border-t-primary"
    spinner.setAttribute("aria-hidden", "true")
    loading.append(spinner)

    root.replaceChildren(loading, screener)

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
    moveAttributionToHeader()

    void loadWidgetScript().catch(() => root.replaceChildren())

    return () => {
      attributionObserver.disconnect()
      attribution?.remove()
      root.replaceChildren()
    }
  }, [])

  return (
    <section
      aria-label="Stock screener"
      className="relative flex h-fit min-h-192 min-w-0 shrink-0 flex-col overflow-hidden rounded-xl border bg-card p-3 shadow-(--surface-shadow)"
    >
      <div ref={rootRef} className="min-h-192 min-w-0 flex-1" />
    </section>
  )
}

function loadWidgetScript() {
  if (!widgetScriptPromise) {
    widgetScriptPromise = new Promise<void>((resolve, reject) => {
      if (customElements.get("vunelix-stock-screener")) {
        resolve()
        return
      }

      const existing = document.querySelector<HTMLScriptElement>(
        `script[src="${widgetScriptUrl}"]`
      )
      if (existing) {
        existing.addEventListener("load", () => resolve(), { once: true })
        existing.addEventListener("error", () => reject(new Error("Vunelix stock screener failed to load.")), { once: true })
        return
      }

      const script = document.createElement("script")
      script.type = "module"
      script.src = widgetScriptUrl
      script.addEventListener("load", () => resolve(), { once: true })
      script.addEventListener("error", () => reject(new Error("Vunelix stock screener failed to load.")), { once: true })
      document.head.append(script)
    })
  }

  return widgetScriptPromise
}
