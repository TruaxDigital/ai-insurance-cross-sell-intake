// The Producer Service Request form (HubSpot form f7f7a2a5...), read from its
// public render definition and turned into a plain schema the app can render,
// validate and submit. Pure functions only, so tests can run them offline.
// Reading the live definition means new options or fields in HubSpot show up
// here without a code change.

export type FieldType = "text" | "email" | "phoneNumber" | "dropdownSelect" | "date" | "textarea" | "file" | "hidden" | string;

export interface FormOption {
  value: string;
  label: string;
}

export interface FormField {
  /** HubSpot property name, e.g. "request_type". */
  name: string;
  /** "0-1" contact, "0-5" ticket. */
  objectTypeId: string;
  type: FieldType;
  label: string;
  required: boolean;
  /** Hidden until one of its rules passes. */
  conditional: boolean;
  ruleIds: string[];
  options: FormOption[];
  /** Fixed values for hidden fields (sent on every submission). */
  fixed: string[];
}

export interface Condition {
  field: string;
  operator: string;
  values: string[];
}

/** Passes when any group passes; a group passes when all its conditions do. */
export interface Rule {
  id: string;
  groups: Condition[][];
}

export interface ServiceForm {
  title: string;
  fields: FormField[];
  rules: Record<string, Rule>;
}

export type Values = Record<string, string>;

type Json = Record<string, unknown>;
const isObj = (v: unknown): v is Json => !!v && typeof v === "object" && !Array.isArray(v);
const str = (v: unknown) => (typeof v === "string" ? v : v == null ? "" : String(v));
const plain = (html: string) => html.replace(/<[^>]*>/g, " ").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();

function collectFields(node: unknown, out: Json[]) {
  if (Array.isArray(node)) return node.forEach((n) => collectFields(n, out));
  if (!isObj(node)) return;
  if (typeof node.propertyReference === "string") {
    out.push(node);
    return;
  }
  for (const k of Object.keys(node)) collectFields(node[k], out);
}

function firstHeading(node: unknown): string {
  if (Array.isArray(node)) {
    for (const n of node) {
      const h = firstHeading(n);
      if (h) return h;
    }
    return "";
  }
  if (!isObj(node)) return "";
  if (node.type === "richText" && typeof node.html === "string") return plain(node.html);
  for (const k of Object.keys(node)) {
    const h = firstHeading(node[k]);
    if (h) return h;
  }
  return "";
}

function parseConditions(node: unknown, out: Condition[][]): void {
  // Shape: group(or) > group(and) > filter. Flatten to OR of ANDs.
  if (!isObj(node)) return;
  if (node.type === "group" && node.branchType === "or" && Array.isArray(node.filters)) {
    for (const g of node.filters) {
      const and: Condition[] = [];
      collectAnd(g, and);
      if (and.length) out.push(and);
    }
    return;
  }
  const and: Condition[] = [];
  collectAnd(node, and);
  if (and.length) out.push(and);
}

function collectAnd(node: unknown, out: Condition[]) {
  if (!isObj(node)) return;
  if (node.type === "filter" && typeof node.propertyReference === "string") {
    const op = isObj(node.operation) ? node.operation : {};
    const values = Array.isArray(op.values) ? op.values.map(str) : op.value != null ? [str(op.value)] : [];
    out.push({ field: node.propertyReference.split("/")[1] ?? "", operator: str(op.operator), values });
    return;
  }
  if (Array.isArray(node.filters)) node.filters.forEach((f) => collectAnd(f, out));
}

/** Turns HubSpot's v4 render definition into a ServiceForm. Throws on a shape it can't read. */
export function parseDefinition(def: unknown): ServiceForm {
  const form = isObj(def) && isObj(def.form) ? def.form : null;
  if (!form || !Array.isArray(form.modules)) throw new Error("The service form definition has no fields");
  const raw: Json[] = [];
  collectFields(form.modules, raw);
  const fields: FormField[] = raw.map((f) => {
    const [objectTypeId, name] = str(f.propertyReference).split("/");
    return {
      name: name ?? "",
      objectTypeId: objectTypeId ?? "",
      type: str(f.type),
      label: plain(str(f.label)),
      required: f.required === true,
      conditional: f.conditionallyHidden === true,
      ruleIds: Array.isArray(f.controllingRuleIds) ? f.controllingRuleIds.map(str) : [],
      options: Array.isArray(f.options)
        ? f.options.filter(isObj).map((o) => ({ value: str(o.value), label: plain(str(o.label)) || str(o.value) }))
        : [],
      fixed: Array.isArray(f.values) ? f.values.map(str) : [],
    };
  }).filter((f) => f.name);
  if (!fields.length) throw new Error("The service form definition has no fields");

  const rules: Record<string, Rule> = {};
  if (isObj(form.logicRules)) {
    for (const [id, r] of Object.entries(form.logicRules)) {
      if (!isObj(r)) continue;
      const action = isObj(r.action) ? str(r.action.type) : "";
      if (action && action !== "showElement") continue;
      const groups: Condition[][] = [];
      parseConditions(r.filter, groups);
      rules[id] = { id, groups };
    }
  }
  return { title: firstHeading(form.modules) || "Producer Service Request", fields, rules };
}

function test(c: Condition, v: string): boolean {
  switch (c.operator) {
    case "isAnyOf":
    case "is":
    case "eq":
      return c.values.includes(v);
    case "isNoneOf":
    case "isNot":
      return v !== "" && !c.values.includes(v);
    case "isKnown":
    case "hasValue":
      return v !== "";
    case "isUnknown":
      return v === "";
    default:
      // An operator we don't know: show the field. Asking for one extra answer
      // beats sending the service team a ticket that misses one.
      return true;
  }
}

/** Names of the fields that show for these answers. Hidden fields' answers don't count. */
export function visibleNames(form: ServiceForm, values: Values): Set<string> {
  let shown = new Set(form.fields.filter((f) => f.type !== "hidden" && !f.conditional).map((f) => f.name));
  // Rules can chain (a shown field controls another), so settle in a few passes.
  for (let pass = 0; pass < 4; pass++) {
    const next = new Set(shown);
    for (const f of form.fields) {
      if (!f.conditional || f.type === "hidden") continue;
      const on = f.ruleIds.some((id) => {
        const r = form.rules[id];
        if (!r) return false;
        return r.groups.some((g) => g.every((c) => test(c, shown.has(c.field) ? (values[c.field] ?? "").trim() : "")));
      });
      if (on) next.add(f.name);
      else next.delete(f.name);
    }
    const same = next.size === shown.size && [...next].every((n) => shown.has(n));
    shown = next;
    if (same) break;
  }
  return shown;
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

/** Field name to message, for every shown field that is missing or wrong. File fields are skipped (attach in HubSpot). */
export function validate(form: ServiceForm, values: Values): Record<string, string> {
  const shown = visibleNames(form, values);
  const errors: Record<string, string> = {};
  for (const f of form.fields) {
    if (!shown.has(f.name) || f.type === "file") continue;
    const v = (values[f.name] ?? "").trim();
    if (!v) {
      if (f.required) errors[f.name] = "Required.";
      continue;
    }
    if (f.type === "email" && !EMAIL.test(v)) errors[f.name] = "Enter a valid email.";
    else if (f.type === "date" && !ISO_DATE.test(v)) errors[f.name] = "Pick a date.";
    else if (f.type === "phoneNumber" && v.replace(/\D/g, "").length < 7) errors[f.name] = "Enter a valid phone number.";
    else if (f.options.length && !v.split(f.type === "multipleCheckboxes" ? ";" : "\u0000").every((x) => f.options.some((o) => o.value === x))) errors[f.name] = "Pick one from the list.";
  }
  return errors;
}

export interface SubmitField {
  objectTypeId: string;
  name: string;
  value: string;
}

/** The fields to send: every shown answer plus the form's fixed hidden values. Unknown keys are dropped. */
export function submissionFields(form: ServiceForm, values: Values): SubmitField[] {
  const shown = visibleNames(form, values);
  const out: SubmitField[] = [];
  for (const f of form.fields) {
    if (f.type === "hidden") {
      for (const v of f.fixed) if (v) out.push({ objectTypeId: f.objectTypeId, name: f.name, value: v });
      continue;
    }
    if (f.type === "file" || !shown.has(f.name)) continue;
    const v = (values[f.name] ?? "").trim();
    if (v) out.push({ objectTypeId: f.objectTypeId, name: f.name, value: v });
  }
  return out;
}

/** Required file fields that show for these answers. The app can't attach files, so it tells the producer. */
export function requiredFiles(form: ServiceForm, values: Values): FormField[] {
  const shown = visibleNames(form, values);
  return form.fields.filter((f) => f.type === "file" && f.required && shown.has(f.name));
}

const norm = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[^a-z]/g, "");

/**
 * Finds the producer's "Submitting Account Executive" option. Labels read
 * "Last, First"; values are short producer codes. Returns "" when no single
 * option matches, so the producer picks it themselves.
 */
export function matchExecutive(options: FormOption[], first: string, last: string): string {
  const f = norm(first);
  const l = norm(last);
  if (!f || !l) return "";
  const hits = options.filter((o) => {
    const [ol, of] = o.label.split(",").map((s) => norm(s ?? ""));
    return !!of && ol === l && (of === f || of.startsWith(f) || f.startsWith(of));
  });
  return hits.length === 1 ? hits[0].value : "";
}

/** Which policy type and LOB field a line of business code belongs to. */
export function lobPlacement(form: ServiceForm, lob: string): { policyType: string; field: string } | null {
  if (!lob) return null;
  const map: [string, string][] = [
    ["Personal", "line_of_business_personal"],
    ["Commercial", "line_of_business_commercial"],
    ["Surety", "line_of_business_surety"],
  ];
  for (const [policyType, field] of map) {
    const f = form.fields.find((x) => x.name === field);
    if (f?.options.some((o) => o.value === lob)) return { policyType, field };
  }
  return null;
}
