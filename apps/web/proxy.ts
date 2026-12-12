import { NextResponse, type NextRequest } from "next/server";

// Signed-out visitors go straight to login instead of seeing the console skeleton and then a 401 bounce.
// Only checks that the cookie exists; the API still validates it (an expired one is bounced by lib/api.ts).
export function proxy(request: NextRequest) {
  if (request.cookies.has("rl_session")) return NextResponse.next();
  const login = new URL("/login", request.url);
  login.searchParams.set("next", request.nextUrl.pathname);
  return NextResponse.redirect(login);
}

export const config = { matcher: ["/app", "/app/:path*"] };
