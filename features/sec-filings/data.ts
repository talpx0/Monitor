import type { SecFiling, SecFilingsPayload } from "./types"

export const SEC_CACHE_TTL = 300_000

const DATABASE_NAME = "talpx-monitor-sec-filings"
const STORE_NAME = "cache"
const CACHE_KEY = "latest"

type CacheRecord = {
  key: string
  cachedAt: number
  filings: SecFiling[]
}

let databasePromise: Promise<IDBDatabase> | null = null

function openDatabase() {
  if (databasePromise) return databasePromise
  const opening = new Promise<IDBDatabase>((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      reject(new Error("IndexedDB is unavailable."))
      return
    }
    const request = indexedDB.open(DATABASE_NAME, 1)
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(STORE_NAME)) {
        request.result.createObjectStore(STORE_NAME, { keyPath: "key" })
      }
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error ?? new Error("Could not open the SEC filing cache."))
    request.onblocked = () => reject(new Error("SEC filing cache upgrade was blocked."))
  })
  databasePromise = opening.catch((error: unknown) => {
    databasePromise = null
    throw error
  })
  return databasePromise
}

function cacheKey(query: string) {
  return query ? "query:" + query.toUpperCase() : CACHE_KEY
}

export async function readSecCache(query = ""): Promise<CacheRecord | null> {
  const database = await openDatabase()
  try {
    return await new Promise((resolve, reject) => {
      const request = database.transaction(STORE_NAME, "readonly").objectStore(STORE_NAME).get(cacheKey(query))
      request.onsuccess = () => {
        const record = request.result as CacheRecord | undefined
        resolve(record && Array.isArray(record.filings) && Number.isFinite(record.cachedAt) ? record : null)
      }
      request.onerror = () => reject(request.error ?? new Error("Could not read SEC filing cache."))
    })
  } finally {
    database.close()
    databasePromise = null
  }
}

export async function writeSecCache(payload: SecFilingsPayload, query = "") {
  const database = await openDatabase()
  try {
    await new Promise<void>((resolve, reject) => {
      const transaction = database.transaction(STORE_NAME, "readwrite")
      transaction.objectStore(STORE_NAME).put({ key: cacheKey(query), cachedAt: payload.fetchedAt, filings: payload.filings } satisfies CacheRecord)
      transaction.oncomplete = () => resolve()
      transaction.onerror = () => reject(transaction.error ?? new Error("Could not update SEC filing cache."))
      transaction.onabort = () => reject(transaction.error ?? new Error("SEC filing cache update was aborted."))
    })
  } finally {
    database.close()
    databasePromise = null
  }
}

