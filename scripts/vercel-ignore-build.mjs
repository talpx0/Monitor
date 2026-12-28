import { execFileSync } from "node:child_process"

const previous = process.env.VERCEL_GIT_PREVIOUS_SHA
const current = process.env.VERCEL_GIT_COMMIT_SHA || "HEAD"

if (!previous) {
  console.log("No previous successful deployment SHA; continue with the build.")
  process.exit(1)
}

let changedFiles
try {
  changedFiles = execFileSync("git", ["diff", "--name-only", previous, current], {
    encoding: "utf8",
  })
    .split("\n")
    .map((file) => file.trim())
    .filter(Boolean)
} catch (error) {
  console.warn("Could not compare deployment commits; continue with the build.", error)
  process.exit(1)
}

const isDataOnly = changedFiles.length > 0 && changedFiles.every((file) =>
  (file.startsWith("data/") && !file.startsWith("data/gmail/")) ||
  file === ".state/earning_state.json"
)

if (isDataOnly) {
  console.log("Only runtime data changed; skip the Vercel build.")
  process.exit(0)
}

console.log("Application or protected archive files changed; continue with the Vercel build.")
process.exit(1)
