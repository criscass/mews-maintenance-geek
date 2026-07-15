import Link from "next/link";

export default function Forbidden() {
  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-3 p-8 text-center">
      <h1 className="text-xl font-semibold">403 — Forbidden</h1>
      <p className="text-sm text-neutral-500">
        You don&apos;t have permission to access this resource.
      </p>
      <Link href="/" className="underline">
        Return home
      </Link>
    </main>
  );
}
