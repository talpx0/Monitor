# Gmail archive

The Go updater is the only code that authenticates to Gmail. It uses the
official `golang.org/x/oauth2` and `google.golang.org/api/gmail/v1` packages,
refreshes access tokens in memory on demand, and never writes access tokens.
It searches with `newer_than:3m`, retrieves messages with `format=full`, and
downloads attachment responses referenced by MIME parts.

## JSON layout

- `data/gmail/index.json` stores the account address, Gmail history checkpoint,
  sync time, and message IDs/date/path entries for quick archive lookups.
- `data/gmail/messages/<id>.json` stores each original full Gmail message JSON
  response without reshaping it.
- `data/gmail/attachments/<message-id>/<attachment-id>.json` stores original
  Gmail attachment endpoint responses, including Base64URL content.

The updater applies a rolling three-calendar-month retention cutoff, removes
expired and deleted local records, and deduplicates by Gmail message ID. It
never modifies Gmail messages. `--full-sync` rebuilds the local archive.

## Next.js

The Gmail page reads only the checked-in JSON files through its server-side
archive loader. It makes no Gmail API requests and does not need a Gmail access
token. The loader decodes MIME text and attachment data and sanitizes HTML
before the page renders it. The archive is kept in the Git repository, not in a
database or separate API service.

The repository containing raw email must remain private. Production Gmail page
and data access are gated by Basic Auth using `GMAIL_VIEWER_USERNAME` and
`GMAIL_VIEWER_PASSWORD`. For local development, leave those unset to use the
local app normally; optionally set them locally to test the gate. Production
fails closed if either is missing.

## Local GoLand use

Set these in the repository-root `.env.local` (already git-ignored) or the
GoLand run configuration:

- `GMAIL_CLIENT_ID`
- `GMAIL_CLIENT_SECRET`
- `GMAIL_REFRESH_TOKEN`

Run from the repository root:

```sh
go run ./cmd/monitor-updater gmail
go run ./cmd/monitor-updater gmail --full-sync
```

Refresh `/gmail` to have Next.js read the resulting JSON files.

## GitHub Actions

Add `GMAIL_CLIENT_ID`, `GMAIL_CLIENT_SECRET`, and `GMAIL_REFRESH_TOKEN` under
**Settings → Secrets and variables → Actions → Secrets**. The workflow supports
manual `workflow_dispatch` and GitHub REST API dispatch. It has no schedule.
Runs are serialized, and the workflow commits archive changes only when the
JSON files actually differ. Keep the repository private because raw email is
committed there.

Dispatch from the CLI:

```sh
gh workflow run gmail-announcements.yml --ref main -f full_sync=false
```

Or send `POST /repos/OWNER/REPO/actions/workflows/gmail-announcements.yml/dispatches`
with a token that has Actions write permission and this JSON body:

```json
{"ref":"main","inputs":{"full_sync":"false"}}
```

For deployments connected to the repository, configure the deployment to build
from the commit created by the workflow so its server-side JSON archive is
refreshed. Configure `GMAIL_VIEWER_USERNAME` and `GMAIL_VIEWER_PASSWORD` in the
Next.js hosting environment as well.
