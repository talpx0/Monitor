import "server-only"

import { readFile } from "node:fs/promises"
import path from "node:path"
import { Buffer } from "node:buffer"
import { unified } from "unified"
import rehypeParse from "rehype-parse"
import rehypeSanitize from "rehype-sanitize"
import rehypeStringify from "rehype-stringify"
import type { Element, Root } from "hast"

type GmailRawAttachment = { id: string; data?: string; size?: number }
type GmailRawMessage = {
  id: string
  threadId?: string
  labelIds?: string[]
  snippet?: string
  internalDate?: string
  payload?: GmailMimePart
  attachments: GmailRawAttachment[]
}
type GmailMimePart = {
  mimeType?: string
  filename?: string
  headers?: Array<{ name?: string; value?: string }>
  body?: { data?: string; size?: number; attachmentId?: string }
  parts?: GmailMimePart[]
}

export type GmailDisplayAttachment = { id: string; filename: string; mimeType: string; size: number; dataUrl?: string }
export type GmailDisplayMessage = {
  id: string
  threadId: string
  sender: string
  recipient: string
  subject: string
  sentAt: string
  receivedAt: string
  plainText: string
  sanitizedHtml: string
  links: string[]
  attachments: GmailDisplayAttachment[]
}

type ArchiveIndex = {
  emailAddress?: string
  updatedAt?: string
  messages?: Array<{
    id: string
    threadId?: string
    internalDate: number
    file: string
    attachments?: string[]
  }>
}

const root = process.cwd()

export async function readGmailArchive(): Promise<{ emailAddress: string; updatedAt: string; messages: GmailDisplayMessage[] }> {
  let index: ArchiveIndex
  try {
    index = JSON.parse(await readFile(path.join(root, "data/gmail/index.json"), "utf8")) as ArchiveIndex
  } catch (error) {
    if (isMissingFile(error)) return { emailAddress: "", updatedAt: "", messages: [] }
    throw error
  }

  const entries = await Promise.all((index.messages ?? []).map(readArchivedMessage))

  return {
    emailAddress: index.emailAddress ?? "",
    updatedAt: index.updatedAt ?? "",
    messages: entries.filter((entry): entry is GmailDisplayMessage => entry !== null).sort((a, b) => Date.parse(b.receivedAt) - Date.parse(a.receivedAt)),
  }
}

export async function readGmailThread(threadId: string): Promise<{ emailAddress: string; messages: GmailDisplayMessage[] }> {
  if (!/^[\w-]+$/.test(threadId)) return { emailAddress: "", messages: [] }

  let index: ArchiveIndex
  try {
    const threadArchivePath = path.join(root, "data/gmail/threads", `${threadId}.json`)
    try {
      index = JSON.parse(await readFile(threadArchivePath, "utf8")) as ArchiveIndex
    } catch (error) {
      if (!isMissingFile(error)) throw error
      index = JSON.parse(await readFile(path.join(root, "data/gmail/index.json"), "utf8")) as ArchiveIndex
    }
  } catch (error) {
    if (isMissingFile(error)) return { emailAddress: "", messages: [] }
    throw error
  }

  const records = (index.messages ?? []).filter((record) => record.id === threadId || record.threadId === threadId)
  const messages = (await Promise.all(records.map(readArchivedMessage)))
    .filter((message): message is GmailDisplayMessage => message !== null)
    .sort((a, b) => Date.parse(a.receivedAt) - Date.parse(b.receivedAt))
  return { emailAddress: index.emailAddress ?? "", messages }
}

async function readArchivedMessage(record: NonNullable<ArchiveIndex["messages"]>[number]): Promise<GmailDisplayMessage | null> {
  try {
    const raw = JSON.parse(await readFile(archivePath(record.file), "utf8")) as Omit<GmailRawMessage, "attachments">
    const attachments = await Promise.all((record.attachments ?? []).map(async (file) => {
      try {
        const attachment = JSON.parse(await readFile(archivePath(file), "utf8")) as GmailRawAttachment
        return { ...attachment, id: path.basename(file, ".json") }
      } catch {
        return null
      }
    }))
    return displayMessage(raw, attachments.filter((item): item is GmailRawAttachment => item !== null))
  } catch {
    return null
  }
}

function displayMessage(raw: Omit<GmailRawMessage, "attachments">, attachmentResponses: GmailRawAttachment[]): GmailDisplayMessage {
  const headers = Object.fromEntries((raw.payload?.headers ?? []).map((header) => [header.name?.toLowerCase() ?? "", decodeHeader(header.value ?? "")]))
  const inlineAttachments: GmailDisplayAttachment[] = []
  const plain: string[] = []
  const html: string[] = []
  const attachmentData = new Map(attachmentResponses.map((attachment) => [attachment.id, attachment]))
  const visit = (part: GmailMimePart) => {
    const mimeType = part.mimeType ?? "application/octet-stream"
    const attachmentId = part.body?.attachmentId
    if (part.filename || attachmentId) {
      const stored = attachmentId ? attachmentData.get(attachmentId) : undefined
      const data = stored?.data
      inlineAttachments.push({
        id: attachmentId ?? `${raw.id}-${inlineAttachments.length}`,
        filename: part.filename || `embedded-${inlineAttachments.length + 1}`,
        mimeType,
        size: part.body?.size ?? stored?.size ?? 0,
        ...(data ? { dataUrl: `data:${isPreviewImage(mimeType) ? mimeType : "application/octet-stream"};base64,${Buffer.from(data, "base64url").toString("base64")}` } : {}),
      })
    } else if (part.body?.data && isPreviewImage(mimeType)) {
      inlineAttachments.push({
        id: `${raw.id}-inline-${inlineAttachments.length}`,
        filename: part.filename || `embedded-image-${inlineAttachments.length + 1}`,
        mimeType,
        size: part.body.size ?? 0,
        dataUrl: `data:${mimeType};base64,${Buffer.from(part.body.data, "base64url").toString("base64")}`,
      })
    } else if (part.body?.data) {
      const decoded = Buffer.from(part.body.data, "base64url").toString("utf8")
      if (mimeType.toLowerCase() === "text/plain") plain.push(decoded)
      if (mimeType.toLowerCase() === "text/html") html.push(decoded)
    }
    for (const child of part.parts ?? []) visit(child)
  }
  if (raw.payload) visit(raw.payload)
  const sourceHtml = html.join("\n")
  const sanitizedHtml = sourceHtml
    ? String(unified().use(rehypeParse, { fragment: true }).use(removeRemoteImageElements).use(rehypeSanitize).use(rehypeStringify).processSync(sourceHtml))
    : ""
  const bodyLinks = `${sanitizedHtml.replace(/<[^>]*>/g, " ")} ${plain.join(" ")}`.match(/https?:\/\/[^\s<>"')]+/g) ?? []
  const htmlLinks = [...sanitizedHtml.matchAll(/<a\b[^>]*\bhref="(https?:[^"#]+)"/gi)].map((match) => match[1])
  const links = [...new Set([...htmlLinks, ...bodyLinks])]
  const receivedAt = raw.internalDate ? new Date(Number(raw.internalDate)).toISOString() : ""
  const sentDate = headers.date ? Date.parse(headers.date) : Number.NaN
  return {
    id: raw.id,
    threadId: raw.threadId ?? raw.id,
    sender: headers.from ?? "Unknown sender",
    recipient: headers.to ?? "",
    subject: headers.subject || "(no subject)",
    sentAt: Number.isFinite(sentDate) ? new Date(sentDate).toISOString() : "",
    receivedAt,
    plainText: plain.join("\n\n"),
    sanitizedHtml,
    links,
    attachments: inlineAttachments,
  }
}

function removeRemoteImageElements() {
  return (tree: Root) => {
    const strip = (node: Root | Element) => {
      node.children = node.children.filter(
        (child) => child.type !== "element" || child.tagName.toLowerCase() !== "img"
      )
      for (const child of node.children) {
        if (child.type === "element") strip(child)
      }
    }
    strip(tree)
  }
}

function isPreviewImage(mimeType: string) {
  return ["image/png", "image/jpeg", "image/gif", "image/webp", "image/avif"].includes(mimeType.toLowerCase())
}

function decodeHeader(value: string) {
  return value.replace(/=\?([^?]+)\?([bBqQ])\?([^?]*)\?=/g, (whole, charset: string, encoding: string, data: string) => {
    try {
      const bytes = encoding.toLowerCase() === "b"
        ? Buffer.from(data, "base64")
        : Buffer.from(data.replace(/_/g, " ").replace(/=([0-9a-f]{2})/gi, (_: string, hex: string) => String.fromCharCode(parseInt(hex, 16))), "binary")
      return new TextDecoder(charset).decode(bytes)
    } catch {
      return whole
    }
  })
}

function archivePath(relative: string) {
  const archiveRoot = path.join(root, "data/gmail")
  const fullPath = path.join(archiveRoot, relative)
  if (fullPath !== archiveRoot && !fullPath.startsWith(archiveRoot + path.sep)) {
    throw new Error("Invalid Gmail archive path")
  }
  return fullPath
}

function isMissingFile(error: unknown): error is NodeJS.ErrnoException {
  return error instanceof Error && "code" in error && (error as NodeJS.ErrnoException).code === "ENOENT"
}
