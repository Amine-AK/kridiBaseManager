import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE, verifySessionToken } from "@/lib/auth";

// Everything except the login page and the PWA files (incl. the barcode reader's .wasm in /scanner/) needs a session.
// /api/maintenance/ checks for itself: the owner's session (POST) or the CRON_SECRET (GET, a scheduled call has no cookie).
export function proxy(request: NextRequest) {
  if (verifySessionToken(request.cookies.get(SESSION_COOKIE)?.value)) return NextResponse.next();
  if (request.nextUrl.pathname.startsWith("/api/")) {
    return NextResponse.json({ error: "سجل الدخول من جديد" }, { status: 401 });
  }
  return NextResponse.redirect(new URL("/login", request.url));
}

export const config = {
  matcher: [
    "/((?!login|api/login|api/maintenance/|_next/static|_next/image|sw\\.js|offline\\.html|manifest\\.webmanifest|favicon\\.ico|icons/|scanner/).*)",
  ],
};
