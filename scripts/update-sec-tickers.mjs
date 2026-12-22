import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises"
import { dirname, resolve } from "node:path"
import { fileURLToPath } from "node:url"

const outputPath = resolve(dirname(fileURLToPath(import.meta.url)), "../data/json/sec-tickers.json")
const secUrl = "https://www.sec.gov/files/company_tickers_exchange.json"
const userAgent = process.env.SEC_USER_AGENT?.trim()

if (!userAgent || !/\S+@\S+\.\S+/.test(userAgent)) {
  throw new Error("Set SEC_USER_AGENT to an identifying app name and contact email (for example: TALPX Monitor contact@example.com).")
}

async function download() {
  let lastError
  for (let attempt = 1; attempt <= 4; attempt += 1) {
    try {
      const response = await fetch(secUrl, {
        headers: { "User-Agent": userAgent, Accept: "application/json" },
        signal: AbortSignal.timeout(30_000),
      })
      if (response.ok) return await response.text()
      const error = new Error(`SEC returned ${response.status} ${response.statusText}`)
      if (![408, 425, 429, 500, 502, 503, 504].includes(response.status)) throw error
      lastError = error
    } catch (error) {
      if (error instanceof Error && /^SEC returned /.test(error.message) && !/\b(?:408|425|429|500|502|503|504)\b/.test(error.message)) throw error
      lastError = error
    }
    if (attempt < 4) await new Promise((resolveDelay) => setTimeout(resolveDelay, 1000 * 2 ** (attempt - 1)))
  }
  throw new Error(`SEC ticker download failed after 4 attempts: ${lastError instanceof Error ? lastError.message : String(lastError)}`)
}

function validate(source) {
  if (!source || typeof source !== "object" || Array.isArray(source)) throw new Error("SEC response must be a JSON object.")
  if (!Array.isArray(source.fields) || !Array.isArray(source.data)) throw new Error("SEC response must contain fields and data arrays.")
  const expectedFields = ["cik", "name", "ticker", "exchange"]
  if (expectedFields.some((field) => !source.fields.includes(field))) throw new Error("SEC response is missing a required mapping field.")
  if (source.data.length === 0) throw new Error("SEC response contains no ticker mappings.")

  const indexes = Object.fromEntries(expectedFields.map((field) => [field, source.fields.indexOf(field)]))
  for (const [index, row] of source.data.entries()) {
    if (!Array.isArray(row) || row.length < source.fields.length) throw new Error(`Invalid SEC record at data[${index}].`)
    if (!Number.isInteger(row[indexes.cik]) || typeof row[indexes.name] !== "string" || !row[indexes.name].trim() || typeof row[indexes.ticker] !== "string" || !row[indexes.ticker].trim() || typeof row[indexes.exchange] !== "string") {
      throw new Error(`SEC record data[${index}] is missing a valid CIK, company name, ticker, or exchange.`)
    }
  }
  return source
}

const raw = await download()
let parsed
try {
  parsed = validate(JSON.parse(raw))
} catch (error) {
  throw new Error(`SEC ticker response validation failed: ${error instanceof Error ? error.message : String(error)}`)
}

const normalized = `${JSON.stringify(parsed, null, 2)}\n`
let current
try {
  current = await readFile(outputPath, "utf8")
} catch (error) {
  if (error?.code !== "ENOENT") throw error
}
if (current === normalized) {
  console.log(`SEC mapping is unchanged (${parsed.data.length} records).`)
  process.exit(0)
}

await mkdir(dirname(outputPath), { recursive: true })
const temporaryPath = `${outputPath}.${process.pid}.tmp`
try {
  await writeFile(temporaryPath, normalized, { flag: "wx" })
  await rename(temporaryPath, outputPath)
} catch (error) {
  await rm(temporaryPath, { force: true })
  throw error
}
console.log(`Wrote ${parsed.data.length} SEC CIK-to-ticker records to ${outputPath}.`)
