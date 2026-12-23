"use client"

import { useEffect, useRef, useState } from "react"

export function SecFilingArticle({ html, source, activeItem }: {
  html: string
  source: string
  activeItem: string
}) {
  const articleRef = useRef<HTMLElement>(null)
  const [missingItem, setMissingItem] = useState(false)

  useEffect(() => {
    // Resolve exhibit links against the filing, not against the app route.
    for (const link of articleRef.current?.querySelectorAll<HTMLAnchorElement>("a[href]") ?? []) {
      const href = link.getAttribute("href")!
      if (href.startsWith("#")) continue
      try {
        const url = new URL(href, source)
        if (!["https:", "http:", "mailto:"].includes(url.protocol)) throw new Error()
        link.href = url.href
        link.target = "_blank"
        link.rel = "noopener noreferrer"
      } catch {
        link.removeAttribute("href")
      }
    }
  }, [html, source])

  useEffect(() => {
    const headings = articleRef.current?.querySelectorAll<HTMLElement>("[data-sec-item]")
    const target = activeItem && Array.from(headings ?? []).find((node) => node.dataset.secItem === activeItem)
    setMissingItem(Boolean(activeItem && !target))
    if (!target) return
    for (let parent = target.parentElement; parent && parent !== articleRef.current; parent = parent.parentElement) {
      if (parent instanceof HTMLDetailsElement) parent.open = true
    }
    target.setAttribute("data-active-item", "")
    target.scrollIntoView({ block: "start" })
    return () => target.removeAttribute("data-active-item")
  }, [activeItem, html])

  return (
    <>
      {missingItem && <p className="mb-2 text-xs text-muted-foreground" role="status">Item heading not found. Showing the full filing.</p>}
      <article
        ref={articleRef}
        className="sec-filing-prose prose prose-sm max-w-none overflow-x-auto wrap-break-word"
        dangerouslySetInnerHTML={{ __html: html }}
      />
    </>
  )
}
