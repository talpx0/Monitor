"use client"

import { useMemo, useState } from "react"
import { useRouter } from "next/navigation"
import Image from "next/image"
import { InboxIcon, RefreshCwIcon, SearchIcon, PaperclipIcon } from "lucide-react"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { PanelScrollArea } from "@/components/ui/panel-scroll-area"
import { getDateTimeFormatter } from "@/lib/intl-formatters"
import type { GmailDisplayMessage } from "./gmail-archive"

export function GmailTestPage({ archive }: {
  archive: { emailAddress: string; updatedAt: string; messages: GmailDisplayMessage[] }
}) {
  const router = useRouter()
  const [sender, setSender] = useState("all")
  const [after, setAfter] = useState("")
  const [before, setBefore] = useState("")
  const [query, setQuery] = useState("")
  const localDateTimeFormatter = getDateTimeFormatter(undefined, {
    year: "numeric",
    month: "numeric",
    day: "numeric",
    hour: "numeric",
    minute: "numeric",
    second: "numeric",
  })

  const senders = useMemo(() => [...new Set(archive.messages.map((message) => message.sender).filter(Boolean))].sort(), [archive.messages])
  const messages = useMemo(() => {
    const needle = query.trim().toLocaleLowerCase()
    return archive.messages.filter((message) => {
      const receivedDay = message.receivedAt ? message.receivedAt.slice(0, 10) : ""
      return (sender === "all" || message.sender === sender)
        && (!after || receivedDay >= after)
        && (!before || receivedDay <= before)
        && (!needle || [message.sender, message.recipient, message.subject, message.plainText].join(" ").toLocaleLowerCase().includes(needle))
    })
  }, [after, archive.messages, before, query, sender])

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-6 p-4 sm:p-6 lg:p-8">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex min-w-0 items-center gap-3">
          <InboxIcon className="size-6 text-primary" aria-hidden="true" />
          <div className="min-w-0">
            <h1 className="font-heading text-2xl font-semibold">Gmail archive</h1>
            <p className="truncate text-sm text-muted-foreground">
              {archive.emailAddress || "Stored Gmail JSON"}{archive.updatedAt ? ` · Synced ${localDateTimeFormatter.format(new Date(archive.updatedAt))}` : " · No GitHub Actions archive yet"}
            </p>
          </div>
        </div>
        <Button type="button" variant="outline" size="sm" onClick={() => router.refresh()}>
          <RefreshCwIcon /> Refresh archive
        </Button>
      </header>

      <Card className="min-h-0 flex-1 gap-0 overflow-hidden">
        <CardHeader className="gap-4 border-b">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <CardTitle className="text-base">Messages</CardTitle>
              <CardDescription>Loaded from the JSON archive produced by GitHub Actions · newest first</CardDescription>
            </div>
            <Badge variant="secondary">{messages.length} of {archive.messages.length}</Badge>
          </div>
          <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-[minmax(12rem,1fr)_minmax(10rem,0.7fr)_minmax(10rem,0.7fr)_minmax(14rem,1.4fr)]">
            <label className="flex min-w-0 flex-col gap-1 text-xs text-muted-foreground">
              Sender
              <select value={sender} onChange={(event) => setSender(event.target.value)} className="h-9 rounded-md border border-input bg-background px-3 text-sm text-foreground">
                <option value="all">All senders</option>
                {senders.map((item) => <option key={item} value={item}>{item}</option>)}
              </select>
            </label>
            <label className="flex flex-col gap-1 text-xs text-muted-foreground">
              Received after
              <Input type="date" value={after} onChange={(event) => setAfter(event.target.value)} aria-label="Received after" />
            </label>
            <label className="flex flex-col gap-1 text-xs text-muted-foreground">
              Received before
              <Input type="date" value={before} onChange={(event) => setBefore(event.target.value)} aria-label="Received before" />
            </label>
            <label className="flex flex-col gap-1 text-xs text-muted-foreground">
              Keyword search
              <span className="relative">
                <SearchIcon className="pointer-events-none absolute inset-s-3 top-2.5 size-4 text-muted-foreground" aria-hidden="true" />
                <Input className="ps-9" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Subject, sender, or message text" />
              </span>
            </label>
          </div>
        </CardHeader>
        <CardContent className="min-h-0 flex-1 p-0">
          <PanelScrollArea className="h-full divide-y divide-border">
            {messages.length ? messages.map((message) => (
              <article key={message.id} className="space-y-3 px-4 py-4 sm:px-6">
                <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
                  <div className="min-w-0">
                    <h2 className="wrap-break-word font-medium">{message.subject}</h2>
                    <p className="mt-1 break-all text-sm text-muted-foreground">From: {message.sender}</p>
                    {message.recipient && <p className="break-all text-xs text-muted-foreground">To: {message.recipient}</p>}
                  </div>
                  <div className="shrink-0 text-end text-xs text-muted-foreground">
                    {message.sentAt && <time dateTime={message.sentAt}>Sent {localDateTimeFormatter.format(new Date(message.sentAt))}</time>}
                    {message.receivedAt && <time className="block" dateTime={message.receivedAt}>Received {localDateTimeFormatter.format(new Date(message.receivedAt))}</time>}
                  </div>
                </div>

                {message.sanitizedHtml ? (
                  <div className="gmail-message-html max-w-none overflow-hidden text-sm [&_a]:text-primary [&_a]:underline [&_img]:max-h-96 [&_img]:max-w-full [&_img]:object-contain [&_table]:max-w-full [&_table]:overflow-auto" dangerouslySetInnerHTML={{ __html: message.sanitizedHtml }} />
                ) : message.plainText ? (
                  <p className="whitespace-pre-wrap wrap-break-word text-sm leading-relaxed">{message.plainText}</p>
                ) : <p className="text-sm italic text-muted-foreground">No readable message body.</p>}

                {message.links.length > 0 && (
                  <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs">
                    {message.links.map((link) => <a key={link} href={link} target="_blank" rel="noopener noreferrer" className="max-w-full truncate text-primary underline" title={link}>{link}</a>)}
                  </div>
                )}

                {message.attachments.length > 0 && (
                  <section className="space-y-2 border-t pt-3" aria-label="Message attachments">
                    <p className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground"><PaperclipIcon className="size-3.5" /> Attachments ({message.attachments.length})</p>
                    <div className="flex flex-wrap gap-3">
                      {message.attachments.map((attachment) => attachment.dataUrl?.startsWith("data:image/") ? (
                        <figure key={attachment.id} className="max-w-full space-y-1">
                          {/* Image bytes originate from the stored Gmail attachment JSON. */}
                          <Image src={attachment.dataUrl} alt={attachment.filename} width={800} height={600} unoptimized className="max-h-72 max-w-full rounded-md border object-contain" />
                          <figcaption className="text-xs text-muted-foreground">{attachment.filename}</figcaption>
                        </figure>
                      ) : attachment.dataUrl ? (
                        <a key={attachment.id} href={attachment.dataUrl} download={attachment.filename} className="inline-flex items-center gap-2 rounded-md border border-input px-3 py-2 text-sm hover:bg-muted">
                          <PaperclipIcon className="size-4" /> {attachment.filename} <span className="text-xs text-muted-foreground">{formatBytes(attachment.size)}</span>
                        </a>
                      ) : (
                        <span key={attachment.id} className="inline-flex items-center gap-2 rounded-md border border-input px-3 py-2 text-sm text-muted-foreground">
                          <PaperclipIcon className="size-4" /> {attachment.filename} · content unavailable
                        </span>
                      ))}
                    </div>
                  </section>
                )}
              </article>
            )) : (
              <div className="p-10 text-center text-sm text-muted-foreground">
                {archive.messages.length ? "No messages match these filters." : "No archive JSON is available yet. Run the Gmail Archive Sync workflow to populate data/gmail/."}
              </div>
            )}
          </PanelScrollArea>
        </CardContent>
      </Card>
    </div>
  )
}

function formatBytes(size: number) {
  if (size < 1024) return `${size} B`
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} KB`
  return `${(size / (1024 * 1024)).toFixed(1)} MB`
}
