import publishers from "@/data/news-feed/publishers.json"

const allowedPublishers = new Set(publishers.map((name) => name.trim().toLowerCase()).filter(Boolean))

export function isAllowedNewsPublisher(name: unknown): boolean {
  return typeof name === "string" && allowedPublishers.has(name.trim().toLowerCase())
}
