import { describe, expect, it } from "vitest"
import { isAllowedNewsPublisher } from "./news-feed-publishers"

describe("news feed publisher whitelist", () => {
  it("accepts approved source names regardless of case and surrounding whitespace", () => {
    expect(isAllowedNewsPublisher("Reuters")).toBe(true)
    expect(isAllowedNewsPublisher("  rEuTeRs  ")).toBe(true)
    expect(isAllowedNewsPublisher("Bloomberg.com")).toBe(true)
  })

  it("rejects missing, unknown and partial matches", () => {
    for (const name of [null, undefined, "", " ", "TMZ", "Reuters clone", "Reuter", "Google News"]) {
      expect(isAllowedNewsPublisher(name)).toBe(false)
    }
  })
})
