"use client"

import { useEffect, useRef } from "react"

const widgetScriptUrl = "https://vunelix.com/assets/bundles/js/widgets/screener/vunelix-stock-screener.js"
let widgetScriptPromise: Promise<void> | undefined

export function StockScreener() {
  const rootRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const root = rootRef.current
    if (!root) return

    const screener = document.createElement("vunelix-stock-screener")
    screener.setAttribute("data-transparent-bg", "true")
    screener.style.display = "block"
    screener.style.width = "100%"
    root.replaceChildren(screener)

    void loadWidgetScript().catch(() => {
      root.replaceChildren()
    })

    return () => root.replaceChildren()
  }, [])

  return (
    <section
      ref={rootRef}
      aria-label="Stock screener"
      className="min-w-0 shrink-0 overflow-hidden"
    />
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
        existing.addEventListener("error", () => reject(new Error("Stock screener failed to load.")), { once: true })
        return
      }

      const script = document.createElement("script")
      script.type = "module"
      script.src = widgetScriptUrl
      script.addEventListener("load", () => resolve(), { once: true })
      script.addEventListener("error", () => reject(new Error("Stock screener failed to load.")), { once: true })
      document.head.append(script)
    })
  }

  return widgetScriptPromise
}
