import { ArrowUpRightIcon, MailIcon } from "lucide-react"

import { Card } from "@/components/ui/card"
import { getDateTimeFormatter } from "@/lib/intl-formatters"
import type { GmailDisplayMessage } from "./gmail-archive"

export function GmailThreadPage({ threadId, messages }: { threadId: string; messages: GmailDisplayMessage[] }) {
  const formatter = getDateTimeFormatter(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  })
  const subject = messages[0]?.subject ?? "Gmail message"

  return (
    <main className="mx-auto flex w-full max-w-5xl min-w-0 flex-col gap-4 p-4 sm:p-6 lg:p-8">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <MailIcon className="size-5 shrink-0 text-primary" aria-hidden="true" />
          <div className="min-w-0">
            <p className="text-xs text-muted-foreground">Gmail message</p>
            <h1 className="truncate font-heading text-xl font-semibold">{subject}</h1>
          </div>
        </div>
        <a
          className="inline-flex shrink-0 items-center gap-1.5 rounded-md border border-input px-3 py-2 text-sm hover:bg-muted"
          href={`https://mail.google.com/mail/u/2/#inbox/${encodeURIComponent(threadId)}`}
          target="_blank"
          rel="noreferrer"
        >
          Open in Gmail <ArrowUpRightIcon className="size-4" aria-hidden="true" />
        </a>
      </header>

      <Card className="gap-0 overflow-hidden p-0">
        {messages.map((message) => (
          <article key={message.id} className="min-w-0 space-y-3 border-b p-4 last:border-b-0 sm:p-6">
            <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1 border-b pb-3">
              <div className="min-w-0">
                <p className="break-all text-sm font-medium">{message.sender}</p>
                {message.recipient && <p className="break-all text-xs text-muted-foreground">To: {message.recipient}</p>}
              </div>
              {message.receivedAt && (
                <time className="shrink-0 text-xs text-muted-foreground" dateTime={message.receivedAt}>
                  {formatter.format(new Date(message.receivedAt))}
                </time>
              )}
            </div>
            {message.sanitizedHtml ? (
              <div
                className="gmail-message-html max-w-none overflow-hidden text-sm [&_a]:text-primary [&_a]:underline [&_img]:max-h-96 [&_img]:max-w-full [&_img]:object-contain [&_table]:max-w-full [&_table]:overflow-auto"
                dangerouslySetInnerHTML={{ __html: message.sanitizedHtml }}
              />
            ) : (
              <p className="whitespace-pre-wrap wrap-break-word text-sm leading-relaxed">{message.plainText}</p>
            )}
          </article>
        ))}
      </Card>
    </main>
  )
}
