import { describe, expect, it } from "vitest"
import { isAllowedNewsPublisher, normalizeNewsPublisherAllowlist } from "./news-feed-publishers"

const allowedPublishers = normalizeNewsPublisherAllowlist(["Reuters", "Bloomberg.com"])

describe("news feed publisher whitelist", () => {
  it("accepts approved source names regardless of case and surrounding whitespace", () => {
    expect(isAllowedNewsPublisher("Reuters", allowedPublishers)).toBe(true)
    expect(isAllowedNewsPublisher("  rEuTeRs  ", allowedPublishers)).toBe(true)
    expect(isAllowedNewsPublisher("Bloomberg.com", allowedPublishers)).toBe(true)
  })

  it("rejects missing, unknown and partial matches", () => {
    for (const name of [null, undefined, "", " ", "TMZ", "Reuters clone", "Reuter", "Google News"]) {
      expect(isAllowedNewsPublisher(name, allowedPublishers)).toBe(false)
    }
  })
})
