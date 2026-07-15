import type {
  ConfigurationGetResponse,
  Limitation,
  MewsReservation,
  MewsResource,
  MewsResourceBlock,
  ReservationsGetAllResponse,
  ReservationState,
  ResourceBlockAddParams,
  ResourceBlocksAddResponse,
  ResourceBlocksGetAllResponse,
  ResourcesGetAllResponse,
  UtcInterval,
} from "./types";

const CLIENT_NAME = "MaintenanceGeek/0.1.0";
const PAGE_SIZE = 500;
const MAX_RETRIES = 3;

export class MewsApiError extends Error {
  constructor(
    message: string,
    public readonly status: number,
    public readonly body: string,
  ) {
    super(message);
    this.name = "MewsApiError";
  }
}

export interface MewsClientOptions {
  platformAddress: string; // e.g. https://api.mews-demo.com
  clientToken: string;
  accessToken: string;
}

export class MewsClient {
  constructor(private readonly options: MewsClientOptions) {}

  private async request<T>(path: string, body: Record<string, unknown>): Promise<T> {
    const url = `${this.options.platformAddress}/api/connector/v1/${path}`;
    const payload = {
      ClientToken: this.options.clientToken,
      AccessToken: this.options.accessToken,
      Client: CLIENT_NAME,
      ...body,
    };

    for (let attempt = 0; ; attempt++) {
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      if (res.status === 429 && attempt < MAX_RETRIES) {
        const retryAfter = Number(res.headers.get("Retry-After")) || 2 ** attempt;
        await new Promise((r) => setTimeout(r, retryAfter * 1000));
        continue;
      }

      if (!res.ok) {
        const text = await res.text();
        throw new MewsApiError(`Mews ${path} failed (${res.status}): ${text}`, res.status, text);
      }

      return (await res.json()) as T;
    }
  }

  private async paginate<TResponse extends { Cursor: string | null }, TItem>(
    path: string,
    body: Record<string, unknown>,
    getItems: (response: TResponse) => TItem[],
  ): Promise<TItem[]> {
    const items: TItem[] = [];
    let cursor: string | null = null;
    do {
      const limitation: Limitation = { Count: PAGE_SIZE, ...(cursor ? { Cursor: cursor } : {}) };
      const response = await this.request<TResponse>(path, { ...body, Limitation: limitation });
      const pageItems = getItems(response);
      items.push(...pageItems);
      // A short page is the last one — Mews may still return a non-null Cursor.
      cursor = pageItems.length < PAGE_SIZE ? null : response.Cursor;
    } while (cursor);
    return items;
  }

  /** Enterprise info — also the cheapest way to validate a token pair. */
  getConfiguration(): Promise<ConfigurationGetResponse> {
    return this.request<ConfigurationGetResponse>("configuration/get", {});
  }

  /** All active space resources (rooms), with categories when available. */
  async getResources(): Promise<ResourcesGetAllResponse & { AllResources: MewsResource[] }> {
    const first = await this.request<ResourcesGetAllResponse>("resources/getAll", {
      Extent: {
        Resources: true,
        ResourceCategories: true,
        ResourceCategoryAssignments: true,
        Inactive: false,
      },
      Limitation: { Count: PAGE_SIZE },
    });

    const all = [...(first.Resources ?? [])];
    let cursor = first.Cursor;
    while (cursor) {
      const page = await this.request<ResourcesGetAllResponse>("resources/getAll", {
        Extent: { Resources: true, Inactive: false },
        Limitation: { Count: PAGE_SIZE, Cursor: cursor },
      });
      all.push(...(page.Resources ?? []));
      cursor = page.Cursor;
    }

    return { ...first, AllResources: all };
  }

  /** Reservations overlapping the interval, for occupancy classification. */
  getReservations(
    collidingUtc: UtcInterval,
    states: ReservationState[] = ["Confirmed", "Started", "Processed"],
  ): Promise<MewsReservation[]> {
    return this.paginate<ReservationsGetAllResponse, MewsReservation>(
      "reservations/getAll/2023-06-06",
      { CollidingUtc: collidingUtc, States: states },
      (r) => r.Reservations ?? [],
    );
  }

  /** Resource blocks colliding with the interval. */
  getResourceBlocks(collidingUtc: UtcInterval): Promise<MewsResourceBlock[]> {
    return this.paginate<ResourceBlocksGetAllResponse, MewsResourceBlock>(
      "resourceBlocks/getAll",
      { CollidingUtc: collidingUtc, ActivityStates: ["Active"] },
      (r) => r.ResourceBlocks ?? [],
    );
  }

  /** Create maintenance blocks. Returns the created blocks with their Mews ids. */
  async addResourceBlocks(blocks: ResourceBlockAddParams[]): Promise<MewsResourceBlock[]> {
    if (blocks.length === 0) return [];
    const response = await this.request<ResourceBlocksAddResponse>("resourceBlocks/add", {
      ResourceBlocks: blocks,
    });
    return response.ResourceBlocks ?? [];
  }

  async deleteResourceBlocks(resourceBlockIds: string[]): Promise<void> {
    if (resourceBlockIds.length === 0) return;
    await this.request("resourceBlocks/delete", { ResourceBlockIds: resourceBlockIds });
  }
}
