import type { Association, CrmRecord, HubSpotApi, Owner } from "@/lib/hubspot";

// In-memory HubSpot stand-in that understands the filters this app uses.
export interface Stored extends CrmRecord {
  type: string;
  associations: Association[];
  createdMs: number;
}

export function makeFakeHubspot(opts: { owners?: Owner[]; failOn?: (type: string, props: Record<string, string>) => string | null } = {}) {
  const store: Stored[] = [];
  let seq = 1000;
  const calls: { op: string; type: string }[] = [];

  const linkedTo = (r: Stored, contactId: string) => r.associations.some((a) => a.to.id === contactId);

  const api: HubSpotApi = {
    async search(type, body: any) {
      calls.push({ op: "search", type });
      const group = body.filterGroups[0];
      const results = store.filter((r) => {
        if (r.type !== type) return false;
        return group.filters.every((f: any) => {
          if (f.propertyName === "associations.contact") return linkedTo(r, f.value);
          const v = r.properties[f.propertyName];
          if (f.propertyName === "createdate" || f.propertyName === "hs_createdate") {
            return f.operator === "GTE" ? r.createdMs >= Number(f.value) : true;
          }
          if (f.operator === "EQ") return v === f.value;
          if (f.operator === "NOT_IN") return !f.values.includes(v);
          return true;
        });
      });
      return { total: results.length, results };
    },
    async create(type, properties, associations = []) {
      calls.push({ op: "create", type });
      const err = opts.failOn?.(type, properties);
      if (err) throw new Error(err);
      const rec: Stored = { id: String(seq++), type, properties: { ...properties }, associations, createdMs: Date.now() };
      store.push(rec);
      return rec;
    },
    async listOwners() {
      return opts.owners ?? [];
    },
    async getPropertyOptions() {
      return [];
    },
  };
  return { api, store, calls, of: (type: string) => store.filter((r) => r.type === type) };
}

export const OWNERS: Owner[] = [
  { id: "665570164", email: "aaron@getcertain.ca", firstName: "Aaron", lastName: "Truax" },
  { id: "75464903", email: "vivek@getcertain.ca", firstName: "Vivek", lastName: "Patel" },
  { id: "1769107851", email: "naresh@getcertain.ca", firstName: "Naresh", lastName: "Vyas" },
  { id: "111", email: "producer@getcertain.ca", firstName: "Pat", lastName: "Producer" },
  { id: "1145590906", email: "doug@getcertain.ca", firstName: "Douglas", lastName: "Dombroski" },
  { id: "81692207", email: "pol@getcertain.ca", firstName: "Pol", lastName: "Gonzalez Perearnau" },
];

export const CARRIERS = [
  { value: "HAL", label: "Intact Insurance" },
  { value: "CGUI", label: "Aviva Canada" },
];
