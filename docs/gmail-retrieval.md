# Mailport

Mailport loads a Gmail thread directly when `/mailport/<thread-id>` is opened.
While the page remains open, it fetches the thread again every five minutes;
leaving the page stops polling. Only the sanitized HTML body is rendered.
OAuth credentials stay on the server; newly fetched email content is not
committed to Git.

Set `GMAIL_CLIENT_ID`, `GMAIL_CLIENT_SECRET`, and `GMAIL_REFRESH_TOKEN` in the
server environment (or repository-root `.env.local` for local development).
Protect `/mailport/*` and `/api/mailport/*` with `GMAIL_VIEWER_USERNAME` and
`GMAIL_VIEWER_PASSWORD`; production fails closed if either is missing.

The app uses the Gmail read-only scope. It refreshes the OAuth access token for
each on-demand request and never stores that short-lived token. The old
GitHub Actions archive-sync workflow is no longer used.
