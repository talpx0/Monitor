import { NextResponse } from "next/server"

const repository = "talpx0/Monitor"
const branch = "main"
const workflow = "prices.yml"
const recentWindowMs = 15 * 60 * 1000

export const dynamic = "force-dynamic"
export const revalidate = 0

export async function GET(request: Request) {
  const token = process.env.GITHUB_TOKEN
  if (!token) return NextResponse.json({ status: "token_missing" }, { status: 503 })
  const runId = new URL(request.url).searchParams.get("runId")
  try {
    if (runId && /^\d+$/.test(runId)) {
      const response = await githubRequest(token, `/actions/runs/${runId}`)
      if (!response.ok) return NextResponse.json({ status: "unavailable" }, { status: 502 })
      const run = await response.json()
      return NextResponse.json({ status: run.status, conclusion: run.conclusion })
    }

    const response = await githubRequest(token, `/actions/workflows/${workflow}/runs?branch=${branch}&per_page=10`)
    if (!response.ok) return NextResponse.json({ status: "unavailable" }, { status: 502 })
    const result = await response.json()
    const runs = Array.isArray(result.workflow_runs) ? result.workflow_runs : []
    const run = runs.find((item: { status?: string }) => item.status === "queued" || item.status === "in_progress")
      ?? runs.find((item: { created_at?: string }) => {
        const createdAt = Date.parse(item.created_at ?? "")
        return Number.isFinite(createdAt) && Date.now() - createdAt < recentWindowMs
      })
    if (!run) return NextResponse.json({ status: "not_found" })
    return NextResponse.json({ status: run.status, conclusion: run.conclusion, runId: run.id })
  } catch {
    return NextResponse.json({ status: "unavailable" }, { status: 502 })
  }
}

function githubRequest(token: string, path: string) {
  return fetch(`https://api.github.com/repos/${repository}${path}`, {
    headers: {
      Accept: "application/vnd.github+json",
      Authorization: `Bearer ${token}`,
      "X-GitHub-Api-Version": "2022-11-28",
    },
    cache: "no-store",
    signal: AbortSignal.timeout(15000),
  })
}
