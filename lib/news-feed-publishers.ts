export function normalizeNewsPublisherAllowlist(value: unknown): ReadonlySet<string> {
  if (!Array.isArray(value)) throw new Error("News publishers JSON must contain an array.")
  return new Set(value
    .filter((name): name is string => typeof name === "string")
    .map((name) => name.trim().toLowerCase())
    .filter(Boolean))
}

export function isAllowedNewsPublisher(name: unknown, allowedPublishers: ReadonlySet<string>): boolean {
  return typeof name === "string" && allowedPublishers.has(name.trim().toLowerCase())
}
