import type { MewsReservation, MewsResourceBlock } from "@/lib/mews/types";

export type RoomEligibility =
  | { kind: "vacant" } // no reservation touches the room today
  | { kind: "departure"; freeFromUtc: Date } // guest leaves today; free after checkout
  | { kind: "ineligible"; reason: string };

export interface EligibilityInput {
  mewsResourceId: string;
  roomState: string | null;
  dayStartUtc: Date;
  dayEndUtc: Date;
  /** Reservations colliding with the day, pre-grouped by AssignedResourceId. */
  reservationsByRoom: Map<string, MewsReservation[]>;
  /** Active Mews blocks colliding with the day, pre-grouped by resource id. */
  blocksByRoom: Map<string, MewsResourceBlock[]>;
}

function resStart(r: MewsReservation): Date {
  return new Date(r.ActualStartUtc ?? r.ScheduledStartUtc);
}

function resEnd(r: MewsReservation): Date {
  return new Date(r.ActualEndUtc ?? r.ScheduledEndUtc);
}

/**
 * Classify one room for today, per the confirmed rules:
 * - vacant all day  -> eligible (best)
 * - departure only  -> eligible after the last checkout
 * - arrival today, stayover, existing block, or OOO/OOS room -> ineligible
 */
export function classifyRoom(input: EligibilityInput): RoomEligibility {
  const { mewsResourceId, roomState, dayStartUtc, dayEndUtc } = input;

  if (roomState === "OutOfOrder" || roomState === "OutOfService") {
    return { kind: "ineligible", reason: `room is ${roomState}` };
  }

  const blocks = input.blocksByRoom.get(mewsResourceId) ?? [];
  if (blocks.length > 0) {
    return { kind: "ineligible", reason: "existing Mews block today" };
  }

  const reservations = input.reservationsByRoom.get(mewsResourceId) ?? [];
  if (reservations.length === 0) {
    return { kind: "vacant" };
  }

  let latestDeparture = dayStartUtc;
  for (const r of reservations) {
    if (r.State === "Canceled") continue;
    const start = resStart(r);
    const end = resEnd(r);
    if (start >= dayStartUtc) {
      return { kind: "ineligible", reason: "arrival today" };
    }
    if (end > dayEndUtc) {
      return { kind: "ineligible", reason: "stayover" };
    }
    if (end > latestDeparture) latestDeparture = end;
  }

  return { kind: "departure", freeFromUtc: latestDeparture };
}

export interface CandidateRoom<T> {
  room: T;
  eligibility: Extract<RoomEligibility, { kind: "vacant" | "departure" }>;
  floor: string | null;
  name: string;
}

/**
 * Order candidates: vacant rooms first, then departures; within each group
 * by floor then room name (numeric-aware) to minimize walking.
 */
export function sortCandidates<T>(candidates: CandidateRoom<T>[]): CandidateRoom<T>[] {
  const collator = new Intl.Collator("en", { numeric: true });
  return [...candidates].sort((a, b) => {
    if (a.eligibility.kind !== b.eligibility.kind) {
      return a.eligibility.kind === "vacant" ? -1 : 1;
    }
    const floorCmp = collator.compare(a.floor ?? "", b.floor ?? "");
    if (floorCmp !== 0) return floorCmp;
    return collator.compare(a.name, b.name);
  });
}
