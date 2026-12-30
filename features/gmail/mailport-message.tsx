"use client"

import { useEffect, useState } from "react"
import { fetchMailHtml } from "@/features/gmail/mailport-cache"

export function measureEmailHeight(html: string) {
  const parsed = new DOMParser().parseFromString(html, "text/html")
  removeComments(parsed.body)
  parsed.querySelectorAll("script, iframe, object, embed").forEach((element) => element.remove())
  parsed.querySelectorAll("*").forEach((element) => {
    for (const attribute of [...element.attributes]) {
      if (attribute.name.toLowerCase().startsWith("on")) element.removeAttribute(attribute.name)
    }
  })

  const host = document.createElement("div")
  host.style.cssText = "position:fixed;left:-10000px;top:0;width:1000px;visibility:hidden;pointer-events:none;z-index:-1"
  const shadow = host.attachShadow({ mode: "closed" })
  const styles = document.createElement("style")
  styles.textContent = [...parsed.querySelectorAll("style")].map((style) => style.textContent).join("\n")
  const content = document.createElement("div")
  content.style.cssText = "display:flow-root;width:1000px;margin:0;padding:0;box-sizing:border-box;font-family:Arial,sans-serif"
  content.innerHTML = parsed.body.innerHTML
  shadow.append(styles, content)
  document.body.append(host)
  const height = Math.ceil(Math.max(content.scrollHeight, content.getBoundingClientRect().height))
  host.remove()
  return Math.max(height, 1)
}

export function emailSvgDataUrl(html: string, height: number) {
  const parsed = new DOMParser().parseFromString(html, "text/html")
  removeComments(parsed.body)
  parsed.body.setAttribute("xmlns", "http://www.w3.org/1999/xhtml")
  const body = new XMLSerializer().serializeToString(parsed.body)
  const width = 1000
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"><foreignObject x="0" y="0" width="${width}" height="${height}">${body}</foreignObject></svg>`
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`
}

export function emailIframeDocument(html: string) {
  const parsed = new DOMParser().parseFromString(html, "text/html")
  removeComments(parsed.body)
  parsed.querySelectorAll("script, iframe, object, embed").forEach((element) => element.remove())
  parsed.querySelectorAll("*").forEach((element) => {
    for (const attribute of [...element.attributes]) {
      if (attribute.name.toLowerCase().startsWith("on")) element.removeAttribute(attribute.name)
    }
  })

  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>
    html,body{margin:0;min-height:100%;width:100%;box-sizing:border-box}
    body{padding:0!important}
    *,*:before,*:after{box-sizing:border-box;user-select:text!important;-webkit-user-select:text!important}
    a,button,input,select,textarea{pointer-events:none!important}
    table.main-table,table[width="660"],table[width="600"]{width:100%!important;max-width:100%!important}
    img{max-width:100%;height:auto}
    html{scrollbar-width:thin;scrollbar-color:rgba(128,128,160,.45) transparent}
    html::-webkit-scrollbar{width:3px;height:3px}
    html::-webkit-scrollbar-thumb{background-color:rgba(128,128,160,.45);border-radius:9999px}
    html::-webkit-scrollbar-thumb:hover{background-color:rgba(128,128,160,.7)}
    html::-webkit-scrollbar-track{background:transparent}
  </style></head><body>${parsed.body.innerHTML}</body></html>`
}

function removeComments(root: Node) {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_COMMENT)
  const comments: Comment[] = []
  while (walker.nextNode()) comments.push(walker.currentNode as Comment)
  comments.forEach((comment) => comment.remove())
}

export function MailportMessage({ threadId }: { threadId: string }) {
  const [html, setHtml] = useState("")

  useEffect(() => {
    let active = true
    let inFlight = false
    const refresh = async () => {
      if (inFlight) return
      inFlight = true
      try {
        const nextHtml = await fetchMailHtml(threadId)
        if (active) setHtml(nextHtml)

      } catch {
        // Keep the last successfully loaded email visible if a periodic refresh fails.
      } finally {
        inFlight = false
      }
    }

    void refresh()
    const timer = window.setInterval(() => void refresh(), 5 * 60 * 1000)
    return () => {
      active = false
      window.clearInterval(timer)
    }
  }, [threadId])

  if (!html) return null
  const iframeDocument = emailIframeDocument(html)
  return (
    <div className="panel-scroll-area h-[calc(100svh-7rem)] min-h-0 min-w-0 overflow-auto rounded-lg border bg-background">
      <iframe
        title="Gmail email content"
        srcDoc={iframeDocument}
        sandbox=""
        className="block h-full min-h-full w-full border-0 bg-white mix-blend-multiply transition-[filter] duration-300 dark:invert dark:mix-blend-screen"
      />
    </div>
  )
}
