import { auth } from "@/lib/auth/server";

// Optimistic redirect-to-login only. Next.js 16 renamed Middleware to Proxy
// (file must be named proxy.ts at the project root) — functionality is the
// same, but it is never the real security boundary; every page/action still
// calls requireUser()/requireRole() in lib/auth/dal.ts.
export default auth.middleware({ loginUrl: "/auth/sign-in" });

export const config = {
  matcher: ["/((?!api|auth|_next/static|_next/image|favicon.ico).*)"],
};
