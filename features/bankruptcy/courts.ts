export type BankruptcyCourt = {
  code: string
  courtName: string
  feedType: "full" | "partial"
  feedUrl: string
  /** CM/ECF RSS is generally refreshed hourly; individual deployments can override this. */
  minimumRefreshMs: number
}

const fullCourtCodes = [
  "alnb", "alsb", "akb", "areb", "arwb", "caeb", "canb", "casb", "cob", "ctb",
  "deb", "dcb", "flnb", "flsb", "ganb", "gub", "ilcb", "ilnb", "ilsb", "insb",
  "iasb", "ksb", "kyeb", "kywb", "lamb", "lawb", "mdb", "mieb", "mnb", "moeb",
  "neb", "nvb", "nmb", "nyeb", "nynb", "nysb", "ncmb", "ndb", "ohnb", "ohsb",
  "paeb", "pawb", "prb", "rib", "scb", "sdb", "tneb", "tnmb", "tnwb", "txnb",
  "txsb", "txwb", "utb", "vtb", "vaeb", "waeb", "wawb", "wvnb", "wvsb", "wiwb",
  "wyb",
] as const

const partialCourtCodes = [
  "almb", "cacb", "flmb", "gamb", "gasb", "hib", "idb", "innb", "ianb", "laeb",
  "meb", "mab", "msnb", "mssb", "mowb", "mtb", "nhb", "njb", "nywb", "ncwb",
  "nmib", "okeb", "oknb", "okwb", "orb", "txeb", "vib", "vawb", "wieb",
] as const

const courtNames: Record<string, string> = {
  almb: "Middle District of Alabama", alnb: "Northern District of Alabama", alsb: "Southern District of Alabama",
  akb: "District of Alaska", areb: "Eastern District of Arkansas", arwb: "Western District of Arkansas",
  cacb: "Central District of California", caeb: "Eastern District of California", canb: "Northern District of California", casb: "Southern District of California",
  cob: "District of Colorado", ctb: "District of Connecticut", deb: "District of Delaware", dcb: "District of Columbia",
  flmb: "Middle District of Florida", flnb: "Northern District of Florida", flsb: "Southern District of Florida",
  gamb: "Middle District of Georgia", ganb: "Northern District of Georgia", gasb: "Southern District of Georgia", gub: "District of Guam",
  hib: "District of Hawaii", idb: "District of Idaho", ilcb: "Central District of Illinois", ilnb: "Northern District of Illinois", ilsb: "Southern District of Illinois",
  ianb: "Northern District of Iowa", iasb: "Southern District of Iowa", innb: "Northern District of Indiana", insb: "Southern District of Indiana",
  ksb: "District of Kansas", kyeb: "Eastern District of Kentucky", kywb: "Western District of Kentucky",
  laeb: "Eastern District of Louisiana", lamb: "Middle District of Louisiana", lawb: "Western District of Louisiana",
  meb: "District of Maine", mab: "District of Massachusetts", mdb: "District of Maryland", mieb: "Eastern District of Michigan", mnb: "District of Minnesota",
  msnb: "Northern District of Mississippi", mssb: "Southern District of Mississippi", moeb: "Eastern District of Missouri", mowb: "Western District of Missouri",
  mtb: "District of Montana", neb: "District of Nebraska", nvb: "District of Nevada", nhb: "District of New Hampshire",
  njb: "District of New Jersey", nmib: "District of the Northern Mariana Islands", nmb: "District of New Mexico",
  nyeb: "Eastern District of New York", nynb: "Northern District of New York", nysb: "Southern District of New York", nywb: "Western District of New York",
  ncmb: "Middle District of North Carolina", ncwb: "Western District of North Carolina", ndb: "District of North Dakota",
  okeb: "Eastern District of Oklahoma", oknb: "Northern District of Oklahoma", okwb: "Western District of Oklahoma", orb: "District of Oregon",
  ohnb: "Northern District of Ohio", ohsb: "Southern District of Ohio", paeb: "Eastern District of Pennsylvania", pawb: "Western District of Pennsylvania",
  prb: "District of Puerto Rico", rib: "District of Rhode Island", scb: "District of South Carolina", sdb: "District of South Dakota",
  tneb: "Eastern District of Tennessee", tnmb: "Middle District of Tennessee", tnwb: "Western District of Tennessee",
  txeb: "Eastern District of Texas", txnb: "Northern District of Texas", txsb: "Southern District of Texas", txwb: "Western District of Texas",
  utb: "District of Utah", vib: "District of the Virgin Islands", vawb: "Western District of Virginia", vaeb: "Eastern District of Virginia",
  vtb: "District of Vermont", waeb: "Eastern District of Washington", wawb: "Western District of Washington",
  wieb: "Eastern District of Wisconsin", wiwb: "Western District of Wisconsin", wvnb: "Northern District of West Virginia", wvsb: "Southern District of West Virginia",
  wyb: "District of Wyoming",
}

type KnownBankruptcyCourtCode = (typeof fullCourtCodes)[number] | (typeof partialCourtCodes)[number]

export const BANKRUPTCY_COURT_STATUS_CODES = {
  active: [
    "njb", "txnb", "flmb", "cacb", "flsb", "ganb", "deb", "nysb", "laeb", "ilnb",
    "canb", "txwb", "cob", "mdb", "caeb", "wawb", "paeb", "mab", "tnmb", "nvb",
    "pawb", "txeb", "vaeb", "mieb", "ksb", "prb", "flnb", "dcb", "insb", "casb",
    "ncwb", "waeb", "areb", "arwb", "alnb", "meb", "orb", "mnb", "nynb", "gamb",
    "ohnb", "ohsb", "lawb", "tnwb", "okwb", "mssb", "neb", "tneb", "alsb", "utb",
    "mowb", "scb", "nywb", "wieb", "moeb", "innb", "almb", "wvnb", "msnb", "kywb",
    "ncmb", "wiwb", "mtb", "lamb", "gasb", "ilsb", "ctb", "nhb", "vawb", "idb",
  ],
  inactive: [
    "akb", "gub", "hib", "ilcb", "ianb", "iasb", "kyeb", "nmb", "ndb", "nmib",
    "okeb", "oknb", "rib", "sdb", "vib", "vtb", "wvsb", "wyb",
  ],
  failed: ["nyeb", "txsb"],
} as const satisfies Record<"active" | "inactive" | "failed", readonly KnownBankruptcyCourtCode[]>

const defaultRefreshMs = positiveInteger(process.env.BANKRUPTCY_COURT_REFRESH_MS, 120_000)
const courtRefreshOverrides = parseRefreshOverrides(process.env.BANKRUPTCY_COURT_REFRESH_OVERRIDES)
const activeCourtCodes = new Set<string>(BANKRUPTCY_COURT_STATUS_CODES.active)

export const BANKRUPTCY_COURTS: BankruptcyCourt[] = [...fullCourtCodes.map((code) => [code, "full"] as const), ...partialCourtCodes.map((code) => [code, "partial"] as const)]
  .filter(([code]) => activeCourtCodes.has(code))
  .map(([code, feedType]) => {
    const courtName = courtNames[code]
    if (!courtName) throw new Error(`Missing bankruptcy court name for ${code}.`)
    return {
      code,
      courtName,
      feedType,
      feedUrl: `https://ecf.${code}.uscourts.gov/cgi-bin/rss_outside.pl`,
      minimumRefreshMs: courtRefreshOverrides[code] ?? defaultRefreshMs,
    }
  })

export const BANKRUPTCY_COURT_COUNT = BANKRUPTCY_COURTS.length

function positiveInteger(value: string | undefined, fallback: number) {
  const parsed = Number(value)
  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback
}

function parseRefreshOverrides(value: string | undefined): Record<string, number> {
  if (!value) return {}
  try {
    const parsed: unknown = JSON.parse(value)
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {}
    return Object.fromEntries(Object.entries(parsed).flatMap(([code, interval]) => {
      if (!Number.isInteger(interval) || Number(interval) <= 0) return []
      return [[code.toLowerCase(), Number(interval)]]
    }))
  } catch {
    return {}
  }
}
