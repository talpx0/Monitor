import { execFileSync, spawnSync } from "node:child_process"
import { createRequire } from "node:module"
import path from "node:path"

const isDemoBuild = process.argv.includes("--demo")
const require = createRequire(import.meta.url)
const nextEntry = require.resolve("next")
const nextCli = path.join(path.dirname(nextEntry), "..", "bin", "next")

function currentCommitSha() {
  try {
    return execFileSync("git", ["rev-parse", "HEAD"], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }).trim()
  } catch {
    return undefined
  }
}

const commitId =
  process.env.NEXT_DEPLOYMENT_ID ||
  process.env.VERCEL_GIT_COMMIT_SHA ||
  process.env.GITHUB_SHA ||
  currentCommitSha()

if (!commitId) {
  console.error("Could not determine the Git commit SHA for NEXT_DEPLOYMENT_ID.")
  process.exit(1)
}
const deploymentId = commitId.slice(0, 32)

const env = {
  ...process.env,
  NEXT_DEPLOYMENT_ID: deploymentId,
  ...(isDemoBuild ? { DEMO_BUILD: "1" } : {}),
}

console.log(`Building Next.js deployment ${deploymentId}`)
const result = spawnSync(process.execPath, [nextCli, "build"], {
  env,
  stdio: "inherit",
})

if (result.error) {
  console.error(result.error)
  process.exit(1)
}

process.exit(result.status ?? 1)
