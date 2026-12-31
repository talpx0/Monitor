# Mailport

Mailport loads a Gmail thread directly when `/mailport/<thread-id>` is opened.
While the page remains open, it fetches the thread again every five minutes;
leaving the page stops polling. Only the sanitized HTML body is rendered.
OAuth credentials stay on the server; newly fetched email content is not
committed to Git.

Set `GMAIL_CLIENT_ID`, `GMAIL_CLIENT_SECRET`, and `GMAIL_REFRESH_TOKEN` in the
server environment (or repository-root `.env.local` for local development).
Mailport pages and `/api/mailport/*` are intentionally public: anyone can list
and read Gmail threads through the app. Do not use this setup for a mailbox that
should remain private. OAuth credentials stay server-side and are not exposed to
visitors.

The app uses the Gmail read-only scope. It refreshes the OAuth access token for
each on-demand request and never stores that short-lived token. The old
GitHub Actions archive-sync workflow is no longer used.
