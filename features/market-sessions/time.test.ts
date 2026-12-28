import { describe, expect, it } from "vitest"

import calendars from "@/data/market-session/market-calendars.json"
import { formatClock, localDayWindow, scheduledStatus, sessionsForLocalDay, type MarketCalendarData } from "./time"

const calendarData = calendars as unknown as MarketCalendarData

describe("market session local-time processing", () => {
  it("uses 23-hour and 25-hour civil-day windows on DST transitions", () => {
    expect(localDayWindow("2026-03-08", "America/New_York").duration).toBe(23 * 60 * 60 * 1000)
    expect(localDayWindow("2026-11-01", "America/New_York").duration).toBe(25 * 60 * 60 * 1000)
  })

  it("includes adjacent exchange dates that overlap the selected local day", () => {
    const nyseSessions = sessionsForLocalDay("2026-11-17", "Asia/Tokyo", calendarData).filter((session) => session.calendarId === "NYSE")
    expect(nyseSessions.map((session) => session.sourceDate)).toEqual(["2026-11-16", "2026-11-17"])
  })

  it("treats supplied breaks as closed scheduled intervals", () => {
    const jpx = sessionsForLocalDay("2026-11-16", "Asia/Tokyo", calendarData).filter((session) => session.calendarId === "JPX")
    const status = scheduledStatus(jpx, Date.parse("2026-11-16T03:00:00.000Z"), "Asia/Tokyo")
    expect(status.state).toBe("break")
    expect(status.detail).toBe("Resumes 12:30")
  })

  it("formats repeated fall-back wall-clock times with distinct offsets", () => {
    const first = formatClock(Date.parse("2026-11-01T05:30:00Z"), "America/New_York", true)
    const second = formatClock(Date.parse("2026-11-01T06:30:00Z"), "America/New_York", true)
    expect(first).not.toBe(second)
  })
})
