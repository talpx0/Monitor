import type { ReactNode } from "react"

import { MailportWorkspace } from "@/features/gmail/mailport-workspace"

export default function MailportLayout({ children }: { children: ReactNode }) {
  return <MailportWorkspace>{children}</MailportWorkspace>
}
