"use client"

import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react"
import { usePathname } from "next/navigation"
import { MailIcon } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Popover, PopoverContent, PopoverHeader, PopoverTitle, PopoverTrigger } from "@/components/ui/popover"
import { HeaderPortal } from "@/kit/shell/header-portal"
import { emailSvgDataUrl, MailportMessage, measureEmailHeight } from "@/features/gmail/mailport-message"
import { fetchMailHtml, fetchMailList } from "@/features/gmail/mailport-cache"

type MailListItem = { threadId: string; subject: string }
const MailportNavigationContext = createContext<(threadId: string) => void>(() => undefined)

export function useMailportNavigation() {
  return useContext(MailportNavigationContext)
}

function MailNavItem({ message, selected, onSelect }: { message: MailListItem; selected: boolean; onSelect: () => void }) {
  const containerRef = useRef<HTMLButtonElement>(null)
  const [preview, setPreview] = useState("")

  useEffect(() => {
    const container = containerRef.current
    if (!container) return
    let active = true
    const loadPreview = async () => {
      try {
        const html = await fetchMailHtml(message.threadId)
        if (active) setPreview(emailSvgDataUrl(html, measureEmailHeight(html)))
      } catch {
        // The subject remains available if a preview cannot be loaded.
      }
    }

    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) {
        observer.disconnect()
        void loadPreview()
      }
    }, { root: container.closest("nav"), rootMargin: "120px" })
    observer.observe(container)
    return () => {
      active = false
      observer.disconnect()
    }
  }, [message.threadId])

  return (
    <button
      ref={containerRef}
      type="button"
      onClick={onSelect}
      aria-current={selected ? "page" : undefined}
      className={`group min-w-0 overflow-hidden rounded-lg border p-2 text-left transition-colors ${selected ? "border-primary bg-primary/10 ring-1 ring-primary/60" : "border-transparent hover:border-border hover:bg-background"}`}
      title={message.subject}
    >
      <span className="block aspect-3/4 overflow-hidden rounded-md border bg-muted">
        {preview && <img src={preview} alt={`Preview of ${message.subject}`} loading="lazy" className="block h-full w-full object-cover object-top mix-blend-multiply transition-[filter] duration-300 dark:invert dark:mix-blend-screen" />}
      </span>
      <span className={`mt-2 block line-clamp-2 text-sm ${selected ? "font-semibold text-primary" : "font-medium"}`}>{message.subject}</span>
    </button>
  )
}

export function MailportWorkspace({ children }: { children: ReactNode }) {
  const pathname = usePathname()
  const routeThreadId = pathname.split("/").filter(Boolean).at(-1) ?? ""
  const [selectedThreadId, setSelectedThreadId] = useState(routeThreadId === "mailport" ? "" : routeThreadId)
  const [messages, setMessages] = useState<MailListItem[]>([])
  const [messagesLoading, setMessagesLoading] = useState(true)
  const [mailMenuOpen, setMailMenuOpen] = useState(false)

  useEffect(() => {
    setSelectedThreadId(routeThreadId === "mailport" ? "" : routeThreadId)
  }, [routeThreadId])

  useEffect(() => {
    const syncFromHistory = () => {
      const parts = window.location.pathname.split("/").filter(Boolean)
      setSelectedThreadId(parts.length > 1 ? parts.at(-1) ?? "" : "")
    }
    window.addEventListener("popstate", syncFromHistory)
    return () => window.removeEventListener("popstate", syncFromHistory)
  }, [])

  const selectThread = (threadId: string) => {
    const href = `/mailport/${encodeURIComponent(threadId)}`
    window.history.pushState(null, "", href)
    setSelectedThreadId(threadId)
  }

  useEffect(() => {
    let active = true
    void fetchMailList<MailListItem>()
      .then((result) => {
        if (active) setMessages(result)
      })
      .catch(() => undefined)
      .finally(() => { if (active) setMessagesLoading(false) })
    return () => { active = false }
  }, [])

  const activeThreadId = selectedThreadId || (routeThreadId === "mailport" ? messages[0]?.threadId ?? "" : "")

  return (
    <MailportNavigationContext.Provider value={selectThread}>
      <HeaderPortal>
        <div className="xl:hidden">
          <Popover open={mailMenuOpen} onOpenChange={setMailMenuOpen}>
            <PopoverTrigger render={<Button type="button" variant="ghost" size="icon-sm" className="size-8" aria-label="Choose an email" title="Choose an email"><MailIcon /></Button>} />
            <PopoverContent align="end" className="flex max-h-[min(28rem,calc(100dvh-5rem))] w-[min(22rem,calc(100vw-2rem))] flex-col overflow-hidden">
              <PopoverHeader className="shrink-0">
                <PopoverTitle>Mail</PopoverTitle>
              </PopoverHeader>
              <div className="panel-scroll-area min-h-0 overflow-y-auto">
                <div className="flex flex-col gap-1">
                  {messagesLoading && messages.length === 0 && <p className="px-2 py-1 text-xs text-muted-foreground">Loading mail…</p>}
                  {!messagesLoading && messages.length === 0 && <p className="px-2 py-1 text-xs text-muted-foreground">No mail available.</p>}
                  {messages.map((message) => {
                    const selected = activeThreadId === message.threadId
                    return (
                      <button
                        key={message.threadId}
                        type="button"
                        onClick={() => {
                          selectThread(message.threadId)
                          setMailMenuOpen(false)
                        }}
                        aria-current={selected ? "page" : undefined}
                        className={`w-full rounded-md px-2.5 py-2 text-left text-sm transition-colors ${selected ? "bg-primary/10 font-medium text-primary" : "hover:bg-muted"}`}
                      >
                        <span className="line-clamp-2">{message.subject}</span>
                      </button>
                    )
                  })}
                </div>
              </div>
            </PopoverContent>
          </Popover>
        </div>
      </HeaderPortal>
      <div className="min-w-0 overflow-hidden rounded-xl bg-card p-4">
        <div className="grid min-w-0 gap-4 xl:grid-cols-[minmax(0,1fr)_240px] xl:items-start">
          <div className="min-w-0">{activeThreadId ? <MailportMessage threadId={activeThreadId} /> : children}</div>
          <nav aria-label="Mail" className="panel-scroll-area hidden h-[calc(100svh-7rem)] min-w-0 overflow-y-auto rounded-lg border bg-card p-3 xl:sticky xl:top-4 xl:block">
            <h2 className="mb-3 text-sm font-medium">Mail</h2>
            <div className="grid grid-cols-2 gap-2 xl:grid-cols-1">
              {messagesLoading && messages.length === 0 && <p className="px-2 py-1 text-xs text-muted-foreground">Loading mail…</p>}
              {!messagesLoading && messages.length === 0 && <p className="px-2 py-1 text-xs text-muted-foreground">No mail available.</p>}
              {messages.map((message) => {
                const selected = activeThreadId === message.threadId
                return (
                  <MailNavItem
                    key={message.threadId}
                    message={message}
                    selected={selected}
                    onSelect={() => selectThread(message.threadId)}
                  />
                )
              })}
            </div>
          </nav>
        </div>
      </div>
    </MailportNavigationContext.Provider>
  )
}
