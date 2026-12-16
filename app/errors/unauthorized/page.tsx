import type { Metadata } from "next"

import { ErrorScreen } from "../error-screen"

export const metadata: Metadata = { title: "Sign in to continue" }

export default function Page() {
  return (
    <ErrorScreen
      code="401"
      title="Unauthorized"
      description="You do not have permission to access this page. Return to the dashboard to continue."
    />
  )
}
