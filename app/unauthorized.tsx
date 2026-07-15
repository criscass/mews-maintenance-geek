import Link from "next/link";

export default function Unauthorized() {
  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-3 p-8 text-center">
      <h1 className="text-xl font-semibold">401 — Sign in required</h1>
      <p className="text-sm text-neutral-500">
        Please sign in to access this page.
      </p>
      <Link href="/auth/sign-in" className="underline">
        Go to sign in
      </Link>
    </main>
  );
}
