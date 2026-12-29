const DATABASE_NAME = "monitor-user-data"
const STORE_NAME = "json-cache"

type CacheRecord<T> = { key: string; cachedAt: number; value: T }

let databasePromise: Promise<IDBDatabase> | null = null

function openDatabase() {
  if (databasePromise) return databasePromise
  databasePromise = new Promise<IDBDatabase>((resolve, reject) => {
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
    request.onerror = () => reject(request.error ?? new Error("Could not open the browser data cache."))
    request.onblocked = () => reject(new Error("Browser data cache upgrade was blocked."))
  }).catch((error: unknown) => {
    databasePromise = null
    throw error
  })
  return databasePromise
}

async function readRecord<T>(key: string): Promise<CacheRecord<T> | null> {
  const database = await openDatabase()
  try {
    return await new Promise((resolve, reject) => {
      const request = database.transaction(STORE_NAME, "readonly").objectStore(STORE_NAME).get(key)
      request.onsuccess = () => resolve((request.result as CacheRecord<T> | undefined) ?? null)
      request.onerror = () => reject(request.error ?? new Error("Could not read the browser data cache."))
    })
  } finally {
    database.close()
    databasePromise = null
  }
}

async function writeRecord<T>(key: string, value: T) {
  const database = await openDatabase()
  try {
    await new Promise<void>((resolve, reject) => {
      const transaction = database.transaction(STORE_NAME, "readwrite")
      transaction.objectStore(STORE_NAME).put({ key, cachedAt: Date.now(), value } satisfies CacheRecord<T>)
      transaction.oncomplete = () => resolve()
      transaction.onerror = () => reject(transaction.error ?? new Error("Could not write the browser data cache."))
      transaction.onabort = () => reject(transaction.error ?? new Error("Browser data cache write was aborted."))
    })
  } finally {
    database.close()
    databasePromise = null
  }
}

export async function fetchJsonWithUserCache<T>(
  url: string,
  { ttlMs, forceRefresh = false }: { ttlMs: number; forceRefresh?: boolean }
): Promise<T> {
  let cached: CacheRecord<T> | null = null
  try {
    cached = await readRecord<T>(url)
    if (!forceRefresh && cached && Date.now() - cached.cachedAt < ttlMs) return cached.value
  } catch {
    // Continue to the network when browser storage is unavailable.
  }

  try {
    const response = await fetch(url, { cache: "no-store" })
    if (!response.ok) throw new Error(`Request failed (${response.status}).`)
    const value = await response.json() as T
    try {
      await writeRecord(url, value)
    } catch {
      // A successful network response should remain usable if IndexedDB is full or disabled.
    }
    return value
  } catch (error) {
    if (cached) return cached.value
    throw error
  }
}
