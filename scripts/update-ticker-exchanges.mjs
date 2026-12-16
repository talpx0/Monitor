import { mkdir, writeFile } from "node:fs/promises"
import { dirname, resolve } from "node:path"
import { fileURLToPath } from "node:url"

const scriptDirectory = dirname(fileURLToPath(import.meta.url))
const outputPath = resolve(scriptDirectory, "../features/earnings/ticker-exchanges.json")
const secUrl = "https://www.sec.gov/files/company_tickers_exchange.json"
const userAgent = process.env.SEC_USER_AGENT

if (!userAgent) {
  throw new Error("Set SEC_USER_AGENT to an identifying app name and contact email before updating the SEC ticker map.")
}

const response = await fetch(secUrl, { headers: { "User-Agent": userAgent } })
if (!response.ok) throw new Error(`SEC ticker download failed (${response.status} ${response.statusText}).`)

const source = await response.json()
if (!Array.isArray(source.data)) throw new Error("Unexpected SEC ticker database format.")

const lookup = Object.fromEntries(
  source.data
    .filter((record) => Array.isArray(record) && typeof record[2] === "string" && record[2].trim())
    .map(([, , ticker, exchange]) => [ticker.toUpperCase(), typeof exchange === "string" ? exchange : null]),
)

await mkdir(dirname(outputPath), { recursive: true })
await writeFile(outputPath, `${JSON.stringify(lookup)}\n`)
console.log(`Wrote ${Object.keys(lookup).length} SEC ticker mappings to ${outputPath}`)
