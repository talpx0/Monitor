import type { Metadata } from "next"
import { redirect } from "next/navigation"

export const metadata: Metadata = { title: "Mailport" }

export default function MailportPage() {
  redirect("/mailport/1a2c47b2ef60ed59")
}
