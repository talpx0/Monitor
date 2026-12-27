# Bankruptcy RSS monitor

The Bankruptcy page reads only `/api/bankruptcy`. The source configuration retains the 90 full/partial court definitions in `features/bankruptcy/courts.ts`, but only the 70 court codes designated active are polled and included in the API's configured-feed count. Inactive and unavailable codes are not requested.

## Refresh controls

- `BANKRUPTCY_CACHE_TTL_MS`: aggregate result lifetime; default `120000` (two minutes).
- `BANKRUPTCY_COURT_REFRESH_MS`: minimum interval between automatic requests to each court; default `120000` (two minutes). The Refresh button bypasses this interval.
- `BANKRUPTCY_COURT_REFRESH_OVERRIDES`: optional JSON object of court-code to minimum interval in milliseconds, for example `{"nysb":3600000,"ilnb":3600000}`.
- `BANKRUPTCY_REQUEST_TIMEOUT_MS`: per-request timeout; default `10000`.
- `BANKRUPTCY_RETRIES`: retries after a failed request; default `2` with exponential delays.
- `BANKRUPTCY_STALE_RETENTION_MS`: how long a prior successful court response may be served after a court errors; default six hours.
- `BANKRUPTCY_FETCH_CONCURRENCY`: concurrent court requests, default `20`, capped at `20`.
- A process-wide sliding-window limiter permits at most 20 outbound request starts per second, including retries.

The page automatically reloads every two minutes. It consumes `/api/bankruptcy?stream=1` as newline-delimited JSON: the server keeps up to 20 court requests in flight, parses and filters each response independently, and emits that court's result as soon as it completes. The page merges, deduplicates, and sorts each emitted result while the other requests continue; it does not wait for a 20-court batch. The Refresh button sends `refresh=1` to bypass each court's normal minimum refresh interval. Forced upstream requests still use the shared concurrency and 20-requests-per-second limits.

Each court response is parsed and chapter-filtered before the worker moves on. Only Chapter 7, 11, and 15 items proceed to debtor classification. A record is returned when its decoded RSS title contains a case-insensitive, whole-word legal entity term from `filter-config.ts`; this allows court titles that place another case name after the debtor name. The SEC company registry is not used. The case-number prefix is removed from the displayed debtor name, and records without a configured entity term are excluded before aggregation.

There is no persisted feed archive. Caches are held in server process memory and may be cold after a deployment or serverless instance replacement. Court feeds are public docket summaries; the UI links to docket reports only when a user explicitly clicks. It never downloads PACER documents.

CM/ECF RSS feeds are court-configured and can differ in enabled event types and rolling windows. A court feed is only polled once per configured interval; court-specific intervals can be overridden as above. Public documentation for some courts describes hourly feed refresh, while PACER describes RSS availability as court-dependent. See the [PACER RSS FAQ](https://pacer.uscourts.gov/help/faqs/how-can-i-receive-case-alerts-using-rss-feed), [Illinois Northern Bankruptcy RSS notice](https://www.ilnb.uscourts.gov/node/39073), and [North Carolina Middle Bankruptcy RSS information](https://www.ncmb.uscourts.gov/node/4228).
