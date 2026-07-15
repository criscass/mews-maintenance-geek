import { asc } from "drizzle-orm";
import { db } from "@/db";
import { userRole, users } from "@/db/schema";
import { ROLE_LABELS, requireRole } from "@/lib/auth/dal";
import {
  createUserAction,
  deactivateUserAction,
  reactivateUserAction,
  setRoleAction,
} from "./actions";

export const dynamic = "force-dynamic";

const inputClass =
  "w-full rounded-lg border border-gray-300 px-3 py-2 text-sm dark:border-gray-600 dark:bg-gray-900";

export default async function AdminUsersPage() {
  const currentUser = await requireRole("admin");

  const userList = await db.select().from(users).orderBy(asc(users.createdAt));

  return (
    <main className="mx-auto max-w-3xl p-4 sm:p-8">
      <h1 className="mb-6 text-2xl font-bold">Users</h1>

      <ul className="space-y-2">
        {userList.map((u) => (
          <li
            key={u.id}
            className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-gray-200 p-4 dark:border-gray-700"
          >
            <div>
              <div className="font-semibold">
                {u.name}{" "}
                {!u.isActive && (
                  <span className="ml-1 rounded-full bg-gray-100 px-2 py-0.5 text-xs text-gray-500 dark:bg-gray-800">
                    deactivated
                  </span>
                )}
              </div>
              <div className="text-sm text-gray-500">{u.email}</div>
            </div>

            <div className="flex items-center gap-2">
              <form action={setRoleAction} className="flex items-center gap-2">
                <input type="hidden" name="userId" value={u.id} />
                <select
                  name="role"
                  defaultValue={u.role}
                  disabled={u.id === currentUser.id}
                  className={inputClass}
                >
                  {userRole.enumValues.map((r) => (
                    <option key={r} value={r}>
                      {ROLE_LABELS[r]}
                    </option>
                  ))}
                </select>
                <button
                  type="submit"
                  disabled={u.id === currentUser.id}
                  className="rounded-lg bg-gray-500 px-3 py-2 text-sm font-medium text-white hover:bg-gray-600 disabled:opacity-50"
                >
                  Save
                </button>
              </form>

              {u.id !== currentUser.id && (
                <form action={u.isActive ? deactivateUserAction : reactivateUserAction}>
                  <input type="hidden" name="userId" value={u.id} />
                  <button
                    type="submit"
                    className="rounded-lg border border-gray-300 px-3 py-2 text-sm font-medium hover:bg-gray-50 dark:border-gray-600 dark:hover:bg-gray-800"
                  >
                    {u.isActive ? "Deactivate" : "Reactivate"}
                  </button>
                </form>
              )}
            </div>
          </li>
        ))}
      </ul>

      <h2 className="mt-10 mb-3 text-lg font-semibold">Invite a new user</h2>
      <form action={createUserAction} className="max-w-sm space-y-4">
        <label className="block text-sm font-medium">
          Name
          <input name="name" required className={`mt-1 ${inputClass}`} />
        </label>
        <label className="block text-sm font-medium">
          Email
          <input name="email" type="email" required className={`mt-1 ${inputClass}`} />
        </label>
        <label className="block text-sm font-medium">
          Temporary password
          <input
            name="password"
            type="text"
            required
            minLength={8}
            className={`mt-1 ${inputClass}`}
          />
        </label>
        <label className="block text-sm font-medium">
          Role
          <select name="role" defaultValue="technician" className={`mt-1 ${inputClass}`}>
            {userRole.enumValues.map((r) => (
              <option key={r} value={r}>
                {ROLE_LABELS[r]}
              </option>
            ))}
          </select>
        </label>
        <button
          type="submit"
          className="w-full rounded-lg bg-blue-600 px-4 py-2.5 font-medium text-white hover:bg-blue-700"
        >
          Create user
        </button>
      </form>
    </main>
  );
}
