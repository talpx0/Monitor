import { NextResponse } from "next/server"
import { renderSecHtml } from "@/rehype_sec"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

const USER_AGENT = process.env.SEC_USER_AGENT ?? ""

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams
  const cik = params.get("cik") ?? ""
  const accession = params.get("accession") ?? ""
  if (!/^\d{1,10}$/.test(cik) || !/^\d{10}-\d{2}-\d{6}$/.test(accession)) {
    return NextResponse.json({ error: "Invalid SEC filing identifier." }, { status: 400 })
  }
  if (!USER_AGENT.includes("@")) {
    return NextResponse.json({ error: "SEC_USER_AGENT must identify TALPX Monitor and include a contact email." }, { status: 503 })
  }

  try {
    const paddedCik = cik.padStart(10, "0")
    const submissionResponse = await fetch("https://data.sec.gov/submissions/CIK" + paddedCik + ".json", {
      headers: { "User-Agent": USER_AGENT, Accept: "application/json" },
      cache: "no-store",
      signal: AbortSignal.timeout(15_000),
    })
    if (!submissionResponse.ok) throw new Error("SEC submission details returned HTTP " + submissionResponse.status + ".")
    const submission = await submissionResponse.json() as {
      filings?: { recent?: { accessionNumber?: string[]; primaryDocument?: string[] } }
    }
    const recent = submission.filings?.recent
    const index = recent?.accessionNumber?.indexOf(accession) ?? -1
    const primaryDocument = index >= 0 ? recent?.primaryDocument?.[index] : undefined
    const safeDocument = primaryDocument && !primaryDocument.includes("..") && !primaryDocument.startsWith("/")
      ? primaryDocument
      : accession.replaceAll("-", "") + ".txt"
    const archiveUrl = new URL(
      safeDocument.split("/").map(encodeURIComponent).join("/"),
      "https://www.sec.gov/Archives/edgar/data/" + Number(paddedCik) + "/" + accession.replaceAll("-", "") + "/"
    )
    const response = await fetch(archiveUrl, {
      headers: { "User-Agent": USER_AGENT, Accept: "text/html,text/plain,application/xml;q=0.9,*/*;q=0.8" },
      cache: "no-store",
      signal: AbortSignal.timeout(20_000),
    })
    if (!response.ok) throw new Error("SEC document returned HTTP " + response.status + ".")
    const raw = await response.text()
    if (raw.length > 8_000_000) throw new Error("SEC document is larger than the preview limit.")
    return NextResponse.json({ html: renderSecHtml(raw), source: archiveUrl.toString() }, { headers: { "Cache-Control": "no-store" } })
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not load this SEC document."
    return NextResponse.json({ error: message }, { status: 502, headers: { "Cache-Control": "no-store" } })
  }
}

