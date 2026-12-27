const FORMATTER_CACHE_LIMIT = 128

const dateTimeFormatters = new Map<string, Intl.DateTimeFormat>()
const numberFormatters = new Map<string, Intl.NumberFormat>()

/** Reuse identical Intl formatters instead of rebuilding them in render loops. */
export function getDateTimeFormatter(
  locales?: Intl.LocalesArgument,
  options: Intl.DateTimeFormatOptions = {}
): Intl.DateTimeFormat {
  const key = formatterKey(locales, options)
  return getCachedFormatter(dateTimeFormatters, key, () => new Intl.DateTimeFormat(locales, options))
}

/** Reuse identical number formatters for chart and dashboard labels. */
export function getNumberFormatter(
  locales?: Intl.LocalesArgument,
  options: Intl.NumberFormatOptions = {}
): Intl.NumberFormat {
  const key = formatterKey(locales, options)
  return getCachedFormatter(numberFormatters, key, () => new Intl.NumberFormat(locales, options))
}

function formatterKey(locales: Intl.LocalesArgument | undefined, options: object) {
  const localeKey = Array.isArray(locales) ? locales.map(String).join(",") : String(locales ?? "")
  const sortedOptions = Object.fromEntries(
    Object.entries(options).sort(([left], [right]) => left.localeCompare(right))
  )
  return `${localeKey}|${JSON.stringify(sortedOptions)}`
}

function getCachedFormatter<T>(cache: Map<string, T>, key: string, create: () => T): T {
  const cached = cache.get(key)
  if (cached) return cached

  if (cache.size >= FORMATTER_CACHE_LIMIT) {
    const oldestKey = cache.keys().next().value
    if (oldestKey !== undefined) cache.delete(oldestKey)
  }

  const formatter = create()
  cache.set(key, formatter)
  return formatter
}
