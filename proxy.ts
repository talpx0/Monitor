import { timingSafeEqual } from "node:crypto"
import { NextRequest, NextResponse } from "next/server"

export function proxy(request: NextRequest) {
  const username = process.env.GMAIL_VIEWER_USERNAME
  const password = process.env.GMAIL_VIEWER_PASSWORD

  // Local development stays convenient; production fails closed unless both
  // independent viewer credentials are configured.
  if ((!username || !password) && process.env.NODE_ENV !== "production") return NextResponse.next()
  if (!username || !password) return new NextResponse("Gmail archive access is not configured.", { status: 503 })

  const authorization = request.headers.get("authorization") ?? ""
  const [scheme, encoded] = authorization.split(" ", 2)
  if (scheme?.toLowerCase() === "basic" && encoded) {
    try {
      const [providedUser, ...passwordParts] = Buffer.from(encoded, "base64").toString("utf8").split(":")
      const providedPassword = passwordParts.join(":")
      if (constantTimeEqual(providedUser ?? "", username) && constantTimeEqual(providedPassword, password)) return NextResponse.next()
    } catch {
      // Invalid Basic credentials fall through to the browser auth challenge.
    }
  }

  return new NextResponse("Authentication required.", {
    status: 401,
    headers: { "WWW-Authenticate": 'Basic realm="TALPX Gmail Archive", charset="UTF-8"', "Cache-Control": "no-store" },
  })
}

export const config = { matcher: ["/gmail/:path*", "/api/gmail/:path*", "/mailport/:path*", "/api/mailport/:path*"] }

function constantTimeEqual(left: string, right: string) {
  const a = Buffer.from(left)
  const b = Buffer.from(right)
  return a.length === b.length && timingSafeEqual(a, b)
}
