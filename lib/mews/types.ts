// Types for the subset of the Mews Connector API this app uses.
// https://docs.mews.com/connector-api

export type RoomState =
  | "Dirty"
  | "Clean"
  | "Inspected"
  | "OutOfService"
  | "OutOfOrder";

export type ResourceBlockType = "OutOfOrder" | "InternalUse";

export type ReservationState =
  | "Enquired"
  | "Requested"
  | "Optional"
  | "Confirmed"
  | "Started"
  | "Processed"
  | "Canceled";

export interface UtcInterval {
  StartUtc: string; // ISO 8601
  EndUtc: string; // ISO 8601
}

export interface Limitation {
  Count: number;
  Cursor?: string | null;
}

// --- resources/getAll -------------------------------------------------------

export interface MewsResource {
  Id: string;
  EnterpriseId: string;
  IsActive: boolean;
  Name: string;
  ParentResourceId: string | null;
  State: RoomState;
  Data: {
    Discriminator: "Space" | "Object" | "Person";
    Value: {
      FloorNumber: string | null;
      LocationNotes: string | null;
    } | null;
  } | null;
  CreatedUtc: string;
  UpdatedUtc: string;
}

export interface ResourceCategory {
  Id: string;
  EnterpriseId?: string;
  IsActive: boolean;
  Type: string;
  Names: Record<string, string>;
  ShortNames?: Record<string, string>;
  Ordering?: number;
  Capacity?: number;
}

export interface ResourceCategoryAssignment {
  Id: string;
  IsActive: boolean;
  CategoryId: string;
  ResourceId: string;
}

export interface ResourcesGetAllResponse {
  Resources: MewsResource[];
  ResourceCategories?: ResourceCategory[];
  ResourceCategoryAssignments?: ResourceCategoryAssignment[];
  Cursor: string | null;
}

// --- resourceBlocks ----------------------------------------------------------

export interface MewsResourceBlock {
  Id: string;
  EnterpriseId: string;
  AssignedResourceId: string;
  IsActive: boolean;
  Type: ResourceBlockType;
  StartUtc: string;
  EndUtc: string;
  Name: string | null;
  Notes: string | null;
  CreatedUtc: string;
  UpdatedUtc: string;
  DeletedUtc: string | null;
}

export interface ResourceBlockAddParams {
  ResourceId: string;
  Type: ResourceBlockType;
  StartUtc: string;
  EndUtc: string;
  Name: string;
  Notes?: string;
}

export interface ResourceBlocksGetAllResponse {
  ResourceBlocks: MewsResourceBlock[];
  Cursor: string | null;
}

export interface ResourceBlocksAddResponse {
  ResourceBlocks: MewsResourceBlock[];
}

// --- reservations/getAll (ver 2023-06-06) -----------------------------------

export interface MewsReservation {
  Id: string;
  ServiceId: string;
  AccountId: string;
  State: ReservationState;
  AssignedResourceId: string | null;
  ScheduledStartUtc: string;
  ScheduledEndUtc: string;
  ActualStartUtc?: string | null;
  ActualEndUtc?: string | null;
  Number?: string;
}

export interface ReservationsGetAllResponse {
  Reservations: MewsReservation[];
  Cursor: string | null;
}

// --- configuration/get -------------------------------------------------------

export interface ConfigurationGetResponse {
  Enterprise: {
    Id: string;
    Name: string;
    TimeZoneIdentifier: string;
    DefaultLanguageCode?: string;
  };
}
