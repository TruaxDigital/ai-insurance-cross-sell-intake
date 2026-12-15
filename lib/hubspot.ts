import "server-only";

// Minimal server-side HubSpot REST client. Uses a private app token from
// HUBSPOT_PRIVATE_APP_TOKEN. The token never leaves the server.

const BASE = "https://api.hubapi.com";

export class HubSpotError extends Error {
  constructor(
    message: string,
    public status: number,
    public category?: string,
    public correlationId?: string,
  ) {
    super(message);
    this.name = "HubSpotError";
  }
}

export interface Association {
  to: { id: string };
  types: { associationCategory: "HUBSPOT_DEFINED"; associationTypeId: number }[];
}

export interface CrmRecord {
  id: string;
  properties: Record<string, string | null>;
  createdAt?: string;
}

export interface Owner {
  id: string;
  email: string;
  firstName?: string;
  lastName?: string;
  archived?: boolean;
  userId?: number;
  /** HubSpot Teams the owner belongs to (returned by the owners API). */
  teams?: { id: string; name: string; primary?: boolean }[];
}

export interface HubSpotTeam {
  id: string;
  name: string;
  userIds: string[];
  secondaryUserIds?: string[];
}

export interface HubSpotApi {
  search(objectType: string, body: unknown): Promise<{ total: number; results: CrmRecord[] }>;
  create(
    objectType: string,
    properties: Record<string, string>,
    associations?: Association[],
  ): Promise<CrmRecord>;
  listOwners(): Promise<Owner[]>;
  /** Needs settings.users.teams.read. Optional: owners already carry their teams. */
  listTeams?(): Promise<HubSpotTeam[]>;
  getPropertyOptions(objectType: string, name: string): Promise<{ value: string; label: string }[]>;
  /** Reads one record by ID (not the search index, which lags behind writes). */
  get?(objectType: string, id: string, properties: string[]): Promise<CrmRecord>;
  /** Broker Buddy confirmed updates only. Patches the given properties on one record. */
  update?(objectType: string, id: string, properties: Record<string, string>): Promise<CrmRecord>;
  /** Stages of one deal pipeline, in board order. */
  pipelineStages?(pipelineId: string): Promise<{ id: string; label: string; metadata?: Record<string, string> }[]>;
}

function token(): string {
  const t = process.env.HUBSPOT_PRIVATE_APP_TOKEN;
  if (!t) throw new HubSpotError("HUBSPOT_PRIVATE_APP_TOKEN is not set on the server", 500, "CONFIG");
  return t;
}

async function call<T>(path: string, init: RequestInit = {}, attempt = 0): Promise<T> {
  const res = await fetch(BASE + path, {
    ...init,
    headers: {
      Authorization: `Bearer ${token()}`,
      "Content-Type": "application/json",
      ...(init.headers || {}),
    },
    cache: "no-store",
  });
  // Retry rate limits and transient errors with a short backoff.
  if ((res.status === 429 || res.status >= 500) && attempt < 3) {
    const wait = Number(res.headers.get("retry-after")) * 1000 || 400 * 2 ** attempt;
    await new Promise((r) => setTimeout(r, wait));
    return call<T>(path, init, attempt + 1);
  }
  const text = await res.text();
  const body = text ? JSON.parse(text) : {};
  if (!res.ok) {
    throw new HubSpotError(
      body.message || `HubSpot returned ${res.status}`,
      res.status,
      body.category,
      body.correlationId,
    );
  }
  return body as T;
}

export const hubspot: HubSpotApi = {
  search(objectType, body) {
    return call(`/crm/v3/objects/${objectType}/search`, { method: "POST", body: JSON.stringify(body) });
  },
  create(objectType, properties, associations = []) {
    return call(`/crm/v3/objects/${objectType}`, {
      method: "POST",
      body: JSON.stringify({ properties, associations }),
    });
  },
  async listOwners() {
    const out: Owner[] = [];
    let after: string | undefined;
    do {
      const q = new URLSearchParams({ limit: "100", archived: "false" });
      if (after) q.set("after", after);
      const page = await call<{ results: Owner[]; paging?: { next?: { after: string } } }>(
        `/crm/v3/owners/?${q}`,
      );
      out.push(...page.results);
      after = page.paging?.next?.after;
    } while (after);
    return out;
  },
  async listTeams() {
    const page = await call<{ results: HubSpotTeam[] }>(`/settings/v3/users/teams`);
    return page.results;
  },
  get(objectType, id, properties) {
    const q = new URLSearchParams({ properties: properties.join(","), archived: "false" });
    return call(`/crm/v3/objects/${objectType}/${encodeURIComponent(id)}?${q}`);
  },
  update(objectType, id, properties) {
    return call(`/crm/v3/objects/${objectType}/${encodeURIComponent(id)}`, {
      method: "PATCH",
      body: JSON.stringify({ properties }),
    });
  },
  async pipelineStages(pipelineId) {
    const p = await call<{ stages: { id: string; label: string; displayOrder: number; archived?: boolean; metadata?: Record<string, string> }[] }>(
      `/crm/v3/pipelines/deals/${encodeURIComponent(pipelineId)}`,
    );
    return p.stages.filter((s) => !s.archived).sort((a, b) => a.displayOrder - b.displayOrder).map(({ id, label, metadata }) => ({ id, label, metadata }));
  },
  async getPropertyOptions(objectType, name) {
    const p = await call<{ options: { value: string; label: string; hidden?: boolean }[] }>(
      `/crm/v3/properties/${objectType}/${name}`,
    );
    return p.options.filter((o) => !o.hidden).map(({ value, label }) => ({ value, label }));
  },
};

/** HubSpot-defined association type IDs (v4). */
export const ASSOC = {
  contactToCompany: 1, // primary company
  dealToContact: 3,
  dealToCompany: 5, // primary company
  taskToContact: 204,
  taskToCompany: 192,
  taskToDeal: 216,
  noteToContact: 202,
  noteToCompany: 190,
  noteToDeal: 214,
} as const;

export function assoc(id: string, typeId: number): Association {
  return { to: { id }, types: [{ associationCategory: "HUBSPOT_DEFINED", associationTypeId: typeId }] };
}

export function recordUrl(objectTypeId: "0-1" | "0-2" | "0-3" | "0-27", id: string): string {
  const portal = process.env.HUBSPOT_PORTAL_ID || "44545004";
  return `https://app.hubspot.com/contacts/${portal}/record/${objectTypeId}/${id}`;
}

export function describeError(e: unknown): string {
  if (e instanceof HubSpotError) {
    const ref = e.correlationId ? ` (HubSpot ref ${e.correlationId})` : "";
    return `HubSpot ${e.status}: ${e.message}${ref}`;
  }
  return e instanceof Error ? e.message : String(e);
}
