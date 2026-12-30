const CACHE_TTL_MS = 5 * 60 * 1000
const DATABASE_NAME = "mailport-cache"
const DATABASE_VERSION = 1
const STORE_NAME = "entries"

type CacheEntry<T> = { key: string; expiresAt: number; value: T }

let databasePromise: Promise<IDBDatabase> | null = null
const inFlightHtml = new Map<string, Promise<string>>()

function openDatabase() {
  if (typeof indexedDB === "undefined") return Promise.reject(new Error("IndexedDB is unavailable."))
  if (databasePromise) return databasePromise

  databasePromise = new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(DATABASE_NAME, DATABASE_VERSION)
    request.onupgradeneeded = () => {
      const database = request.result
      if (!database.objectStoreNames.contains(STORE_NAME)) database.createObjectStore(STORE_NAME, { keyPath: "key" })
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error ?? new Error("Unable to open the Mailport cache."))
    request.onblocked = () => reject(new Error("The Mailport cache is blocked by another tab."))
  }).catch((error: unknown) => {
    databasePromise = null
    throw error
  })

  return databasePromise
}

async function readCache<T>(key: string): Promise<T | null> {
  try {
    const database = await openDatabase()
    return await new Promise<T | null>((resolve, reject) => {
      const transaction = database.transaction(STORE_NAME, "readonly")
      const request = transaction.objectStore(STORE_NAME).get(key)
      request.onsuccess = () => {
        const entry = request.result as CacheEntry<T> | undefined
        if (!entry || typeof entry.expiresAt !== "number" || entry.expiresAt <= Date.now()) {
          if (entry) void deleteCache(key)
          resolve(null)
          return
        }
        resolve(entry.value)
      }
      request.onerror = () => reject(request.error ?? new Error("Unable to read the Mailport cache."))
    })
  } catch {
    return null
  }
}

async function writeCache<T>(key: string, value: T) {
  try {
    const database = await openDatabase()
    await new Promise<void>((resolve, reject) => {
      const transaction = database.transaction(STORE_NAME, "readwrite")
      transaction.objectStore(STORE_NAME).put({ key, value, expiresAt: Date.now() + CACHE_TTL_MS } satisfies CacheEntry<T>)
      transaction.oncomplete = () => resolve()
      transaction.onerror = () => reject(transaction.error ?? new Error("Unable to write the Mailport cache."))
      transaction.onabort = () => reject(transaction.error ?? new Error("Mailport cache write was aborted."))
    })
  } catch {
    // Storage can be unavailable or out of quota; mail loading continues from the network.
  }
}

async function deleteCache(key: string) {
  try {
    const database = await openDatabase()
    const transaction = database.transaction(STORE_NAME, "readwrite")
    transaction.objectStore(STORE_NAME).delete(key)
  } catch {
    // An expired entry is ignored even if it cannot be removed.
  }
}

export async function fetchMailHtml(threadId: string) {
  const key = `html:${threadId}`
  const cached = await readCache<string>(key)
  if (cached !== null) return cached

  const existingRequest = inFlightHtml.get(key)
  if (existingRequest) return existingRequest

  const request = (async () => {
    const response = await fetch(`/api/mailport/${encodeURIComponent(threadId)}`, { cache: "no-store" })
    if (!response.ok) throw new Error("Unable to load this email.")
    const result = await response.json() as { html?: string }
    if (typeof result.html !== "string") throw new Error("Email content was missing.")
    await writeCache(key, result.html)
    return result.html
  })()

  inFlightHtml.set(key, request)
  try {
    return await request
  } finally {
    inFlightHtml.delete(key)
  }
}

export async function fetchMailList<T>() {
  const cached = await readCache<T[]>("list")
  if (cached !== null) return cached

  const response = await fetch("/api/mailport/messages", { cache: "no-store" })
  if (!response.ok) throw new Error("Unable to load the mail list.")
  const result = await response.json() as { messages?: T[] }
  const messages = Array.isArray(result.messages) ? result.messages : []
  await writeCache("list", messages)
  return messages
}
