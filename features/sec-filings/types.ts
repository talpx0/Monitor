export type SecFiling = {
  accessionNumber: string
  cik: string
  filingCik: string
  tickers: string[]
  exchange?: string | null
  companyName: string
  form: string
  filedAt: string
  acceptanceTime: string
  items: string[]
  documentUrl: string
  filingUrl: string
}

export type SecFilingsPayload = {
  filings: SecFiling[]
  fetchedAt: number
  source: "SEC EDGAR"
}
