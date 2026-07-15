// Timezone helpers built on Intl — hotels live in their own timezone,
// Mews speaks UTC, and Vercel crons run in UTC.

function tzOffsetMs(timeZone: string, date: Date): number {
  const dtf = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  });
  const parts = Object.fromEntries(
    dtf.formatToParts(date).map((p) => [p.type, p.value]),
  );
  const asUtc = Date.UTC(
    Number(parts.year),
    Number(parts.month) - 1,
    Number(parts.day),
    Number(parts.hour === "24" ? 0 : parts.hour),
    Number(parts.minute),
    Number(parts.second),
  );
  return asUtc - date.getTime();
}

/** Calendar date (y/m/d) of `date` as seen in `timeZone`. */
export function localDateParts(
  timeZone: string,
  date: Date = new Date(),
): { year: number; month: number; day: number } {
  const dtf = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  const [year, month, day] = dtf.format(date).split("-").map(Number);
  return { year, month, day };
}

/** `YYYY-MM-DD` of `date` in `timeZone` (matches Postgres `date` column format). */
export function localDateString(timeZone: string, date: Date = new Date()): string {
  const { year, month, day } = localDateParts(timeZone, date);
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

/** UTC instant of local wall-clock time `hh:mm` on the given local date. */
export function localTimeToUtc(
  timeZone: string,
  local: { year: number; month: number; day: number },
  hhmm: string,
): Date {
  const [hh, mm] = hhmm.split(":").map(Number);
  const guess = Date.UTC(local.year, local.month - 1, local.day, hh, mm);
  // Two-pass to converge across DST boundaries.
  let offset = tzOffsetMs(timeZone, new Date(guess));
  offset = tzOffsetMs(timeZone, new Date(guess - offset));
  return new Date(guess - offset);
}

/** [start, end) of the local calendar day containing `date`, as UTC instants. */
export function localDayIntervalUtc(
  timeZone: string,
  date: Date = new Date(),
): { startUtc: Date; endUtc: Date } {
  const parts = localDateParts(timeZone, date);
  const startUtc = localTimeToUtc(timeZone, parts, "00:00");
  const nextDay = new Date(startUtc.getTime() + 36 * 3600 * 1000);
  const nextParts = localDateParts(timeZone, nextDay);
  const endUtc = localTimeToUtc(timeZone, nextParts, "00:00");
  return { startUtc, endUtc };
}
