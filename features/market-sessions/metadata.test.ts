import calendars from "@/data/market-session/market-calendars.json"
import { describe, expect, it } from "vitest"

import { MARKET_METADATA, MARKET_REGIONS } from "./metadata"

describe("market calendar metadata", () => {
  it("maps every supplied calendar ID exactly once", () => {
    const ids = Object.keys(calendars)
    expect(new Set(ids).size).toBe(ids.length)
    expect(Object.keys(MARKET_METADATA).sort()).toEqual(ids.sort())
  })

  it("has valid region, timezone, country and UTC schedule metadata", () => {
    for (const [id, calendar] of Object.entries(calendars)) {
      const metadata = MARKET_METADATA[id as keyof typeof MARKET_METADATA]
      expect(MARKET_REGIONS).toContain(metadata.region)
      expect(metadata.countryCode).toMatch(/^[A-Z]{2}$/)
      expect(() => new Intl.DateTimeFormat("en", { timeZone: metadata.timeZone })).not.toThrow()
      expect(calendar.timezone).toBeTruthy()
      expect(calendar.sessions.length).toBeGreaterThan(0)

      for (const session of calendar.sessions) {
        expect(session.market_open).toMatch(/Z$/)
        expect(session.market_close).toMatch(/Z$/)
        expect(Date.parse(session.market_open)).toBeLessThan(Date.parse(session.market_close))
        const breakStart = "break_start" in session ? session.break_start : undefined
        const breakEnd = "break_end" in session ? session.break_end : undefined
        expect(breakStart === undefined).toBe(breakEnd === undefined)
      }
    }
  })
})
