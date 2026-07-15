import { NextResponse, type NextRequest } from "next/server";
import { auth } from "@/lib/auth/server";

// Optimistic redirect-to-login only. Next.js 16 renamed Middleware to Proxy
// (file must be named proxy.ts at the project root) — functionality is the
// same, but it is never the real security boundary; every page/action still
// calls requireUser()/requireRole() in lib/auth/dal.ts.
const neonAuthMiddleware = auth.middleware({ loginUrl: "/auth/sign-in" });

// Only guard GET navigations: the Neon Auth middleware validates sessions by
// proxying the incoming request's method to its get-session endpoint, which
// accepts only GET — so running it on POST (every server action) bounces
// signed-in users to the login page. Actions are covered by requireUser().
export default function proxy(request: NextRequest) {
  if (request.method !== "GET") return NextResponse.next();
  return neonAuthMiddleware(request);
}

export const config = {
  matcher: ["/((?!api|auth|_next/static|_next/image|favicon.ico).*)"],
};
