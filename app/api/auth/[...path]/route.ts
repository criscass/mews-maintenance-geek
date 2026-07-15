import { auth } from "@/lib/auth/server";

const { GET, POST: handlePost } = auth.handler();

export { GET };

type RouteContext = { params: Promise<{ path: string[] }> };

// Invite-only: block direct self-signup against the managed auth endpoint.
// Accounts are provisioned exclusively via the admin user-management page.
export async function POST(request: Request, context: RouteContext) {
  const { path } = await context.params;
  if (path[0] === "sign-up") {
    return new Response("Not found", { status: 403 });
  }
  return handlePost(request, context);
}
