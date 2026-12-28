import "server-only"

const DATA_BASE_URL = "https://raw.githubusercontent.com/talpx0/Monitor/main/data"
const DEFAULT_REVALIDATE_SECONDS = 60

export async function readPublishedJson<T>(
  relativePath: string,
  revalidateSeconds = DEFAULT_REVALIDATE_SECONDS
): Promise<T> {
  const segments = relativePath.split("/")
  if (
    !relativePath.endsWith(".json") ||
    segments.some((segment) => !segment || segment === "." || segment === "..") ||
    relativePath.startsWith("gmail/")
  ) {
    throw new Error("Invalid published data path.")
  }

  const encodedPath = segments.map(encodeURIComponent).join("/")
  const response = await fetch(`${DATA_BASE_URL}/${encodedPath}`, {
    next: { revalidate: revalidateSeconds },
  })
  if (!response.ok) {
    throw new Error(`Published data request failed for ${relativePath} (${response.status}).`)
  }
  return response.json() as Promise<T>
}
