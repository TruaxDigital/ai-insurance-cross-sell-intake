import {
  LOB_BY_KEY,
  MONTH_TO_HUBSPOT,
  CROSS_SELL_STATUS_INITIAL,
  LEAD_SOURCE,
  DEAL_DIVISION,
  DEAL_DEPARTMENT,
  type DealRoute,
  type LobDef,
} from "./lobs";
import type { LineResult, Submission, SubmissionLine, SubmitResponse } from "./schema";
import { ASSOC, assoc, describeError, recordUrl, type HubSpotApi, type Association } from "./hubspot";
import { fallbackOwnerEmail, loadOwners, namedOwner, type OwnerDirectory } from "./owners";
import { buildTeams, type TeamInfo } from "./teams";
import { addBusinessDays, escapeHtml, formatMoney, matchCarrier, splitName, type CarrierOption } from "./util";

export interface SubmitDeps {
  api: HubSpotApi;
  carriers: () => Promise<CarrierOption[]>;
  now?: Date;
  dedupeDays?: number;
}

const DAY = 24 * 60 * 60 * 1000;

export function dedupeDays(): number {
  const n = Number(process.env.DEDUPE_WINDOW_DAYS);
  return Number.isFinite(n) && n > 0 ? n : 90;
}

export function taskSubject(clientName: string, lobLabel: string) {
  return `Cross-sell follow-up: ${clientName} - ${lobLabel}`;
}

export function dealName(clientName: string, lobLabel: string) {
  return `${clientName} - ${lobLabel} - Cross-Sell`;
}

function xDateText(line: SubmissionLine): string {
  if (line.exactDate) return line.exactDate;
  if (line.renewalMonth) return `${MONTH_TO_HUBSPOT[line.renewalMonth]} (month only)`;
  return "Not captured";
}

/**
 * Group and Life pipeline. Set GLIF_PIPELINE_ID and GLIF_STAGE_ID (and optionally
 * GLIF_CLOSED_STAGES, comma separated) to turn Group and Life lines into deals.
 * Until then they are tasks for the group benefits lead.
 */
export function glifRoute(): DealRoute | undefined {
  const pipeline = (process.env.GLIF_PIPELINE_ID || "").trim();
  const dealstage = (process.env.GLIF_STAGE_ID || "").trim();
  if (!pipeline || !dealstage) return undefined;
  const closedStages = (process.env.GLIF_CLOSED_STAGES || "").split(",").map((x) => x.trim()).filter(Boolean);
  return { pipeline, dealstage, closedStages };
}

export function routeFor(def: LobDef): DealRoute | undefined {
  if (def.dealRoute) return def.dealRoute;
  if (def.key === "GLIF") return glifRoute();
  return undefined;
}

/** Resolve owner for a line. Returns ownerId (or undefined) plus warnings. */
function resolveOwner(
  line: SubmissionLine,
  def: LobDef,
  producerEmail: string,
  dir: OwnerDirectory,
  teams: TeamInfo[],
  isDeal: boolean,
): { ownerId?: string; warnings: string[] } {
  const warnings: string[] = [];
  const fallback = () => {
    const fb = fallbackOwnerEmail();
    if (!fb) return undefined;
    const o = dir.byEmail(fb);
    if (o) warnings.push(`Assigned to the fallback owner ${fb} instead.`);
    return o?.id;
  };

  // Specialist lines go to one person, whoever logged them.
  if (def.fixedOwner) {
    const name = namedOwner(def.fixedOwner);
    const o = dir.byName(name);
    if (o) return { ownerId: o.id, warnings };
    warnings.push(`"${name}" was not found in HubSpot. The record was created without an owner.`);
    return { ownerId: fallback(), warnings };
  }

  if (line.ownerChoice === "assign") {
    const o = dir.byEmail(line.assignedProducerEmail);
    const teamName = def.team ?? line.assignedTeam;
    const team = teams.find((t) => t.name === teamName);
    if (o && team && team.members.length && !team.members.some((m) => m.ownerId === o.id)) {
      warnings.push(`${line.assignedProducerEmail} is not on the ${team.label} team. Assigned anyway.`);
    }
    if (o) return { ownerId: o.id, warnings };
    warnings.push(
      `No HubSpot owner matches ${line.assignedProducerEmail}. The record was created without an owner.`,
    );
    const id = fallback();
    if (id) warnings[warnings.length - 1] = `No HubSpot owner matches ${line.assignedProducerEmail}.`;
    return { ownerId: id, warnings };
  }

  if (isDeal) {
    const o = dir.byEmail(producerEmail);
    if (o) return { ownerId: o.id, warnings };
    warnings.push(`No HubSpot owner matches ${producerEmail}. The deal was created without an owner.`);
    const id = fallback();
    if (id) warnings[warnings.length - 1] = `No HubSpot owner matches ${producerEmail}.`;
    return { ownerId: id, warnings };
  }

  const name = namedOwner("OTHER");
  const o = dir.byName(name);
  if (o) return { ownerId: o.id, warnings };
  warnings.push(`Default owner "${name}" was not found in HubSpot. The task was created without an owner.`);
  return { ownerId: fallback(), warnings };
}

function lineSummaryHtml(line: SubmissionLine, carrierText: string, referrer: string): string {
  const rows: [string, string][] = [
    ["Carrier", carrierText || "Not captured"],
    ["Premium", line.premium === "" ? "Not captured" : formatMoney(line.premium)],
    ["X-date", xDateText(line)],
    ["Satisfaction", line.satisfaction || "Not captured"],
    ["Quote requested", line.quoteRequested ? "Yes" : "No"],
    ["Notes", line.notes || "None"],
    ["Referring producer", referrer],
  ];
  return rows.map(([k, v]) => `<strong>${escapeHtml(k)}:</strong> ${escapeHtml(v)}`).join("<br>");
}

export async function processSubmission(sub: Submission, deps: SubmitDeps): Promise<SubmitResponse> {
  const { api } = deps;
  const now = deps.now ?? new Date();
  const windowStart = String(now.getTime() - (deps.dedupeDays ?? dedupeDays()) * DAY);
  const warnings: string[] = [];
  const results: LineResult[] = [];

  // Owners and carriers. Failures here degrade, they do not block.
  let dir: OwnerDirectory;
  try {
    dir = await loadOwners(api);
  } catch (e) {
    warnings.push(`Could not load HubSpot owners (${describeError(e)}). Lines were created without owners.`);
    dir = { byEmail: () => undefined, byName: () => undefined, all: () => [] };
  }
  const teams = buildTeams(dir, null);
  let carriers: CarrierOption[] = [];
  try {
    carriers = await deps.carriers();
  } catch (e) {
    warnings.push(`Could not load the carrier list (${describeError(e)}). Carriers were saved as free text.`);
  }

  // 1. Company (optional), find or create by exact name.
  let company: SubmitResponse["company"];
  if (sub.clientCompany) {
    try {
      const found = await api.search("companies", {
        filterGroups: [{ filters: [{ propertyName: "name", operator: "EQ", value: sub.clientCompany }] }],
        properties: ["name"],
        limit: 1,
      });
      if (found.results[0]) {
        company = { id: found.results[0].id, url: recordUrl("0-2", found.results[0].id), created: false };
      } else {
        const c = await api.create("companies", { name: sub.clientCompany });
        company = { id: c.id, url: recordUrl("0-2", c.id), created: true };
      }
    } catch (e) {
      warnings.push(`Company step failed: ${describeError(e)}. Records were not linked to a company.`);
    }
  }

  // 2. Contact, find or create by email. Without a contact nothing else can attach.
  let contact: SubmitResponse["contact"];
  try {
    const found = await api.search("contacts", {
      filterGroups: [{ filters: [{ propertyName: "email", operator: "EQ", value: sub.clientEmail }] }],
      properties: ["email", "firstname", "lastname"],
      limit: 1,
    });
    if (found.results[0]) {
      contact = { id: found.results[0].id, url: recordUrl("0-1", found.results[0].id), created: false };
    } else {
      const { firstname, lastname } = splitName(sub.clientName);
      // Deal Source on deals is a property sync from the contact's Lead Source
      // (read-only through the API), so attribution is set on new contacts only.
      // Existing contacts keep their original Lead Source.
      const props: Record<string, string> = { email: sub.clientEmail, firstname, lead_source: LEAD_SOURCE };
      if (lastname) props.lastname = lastname;
      if (sub.clientCompany) props.company = sub.clientCompany;
      const c = await api.create(
        "contacts",
        props,
        company ? [assoc(company.id, ASSOC.contactToCompany)] : [],
      );
      contact = { id: c.id, url: recordUrl("0-1", c.id), created: true };
    }
  } catch (e) {
    return {
      ok: false,
      company,
      lines: [],
      warnings,
      error: `Could not find or create the client contact. ${describeError(e)}. Use Copy as JSON so nothing is lost.`,
    };
  }

  // 3. Each line, independently.
  for (const [index, line] of sub.lines.entries()) {
    const def = LOB_BY_KEY[line.lobKey];
    const route = routeFor(def);
    const kind = route ? "deal" : "task";
    const base: LineResult = { index, lobKey: line.lobKey, lobLabel: line.lobLabel, kind, status: "created", warnings: [] };
    try {
      const owner = resolveOwner(line, def, sub.producerEmail, dir, teams, kind === "deal");
      base.warnings.push(...owner.warnings);

      const matched = line.carrier ? matchCarrier(line.carrier, carriers) : null;
      const carrierText = matched ? matched.label : line.carrier;
      if (line.carrier && !matched && kind === "deal") {
        base.warnings.push(`"${line.carrier}" is not on the HubSpot carrier list. Saved as free text in Current Coverage Details.`);
      }

      if (route) {
        const filters: Record<string, unknown>[] = [
          { propertyName: "pipeline", operator: "EQ", value: route.pipeline },
          { propertyName: "line_of_business", operator: "EQ", value: def.hubspotLob },
          { propertyName: "createdate", operator: "GTE", value: windowStart },
          { propertyName: "associations.contact", operator: "EQ", value: contact.id },
        ];
        if (route.closedStages.length) {
          filters.splice(2, 0, { propertyName: "dealstage", operator: "NOT_IN", values: route.closedStages });
        }
        const dup = await api.search("deals", {
          filterGroups: [{ filters }],
          properties: ["dealname"],
          sorts: [{ propertyName: "createdate", direction: "DESCENDING" }],
          limit: 1,
        });
        if (dup.results[0]) {
          const existing = dup.results[0];
          await api.create(
            "notes",
            {
              hs_timestamp: now.toISOString(),
              hs_note_body:
                `<p><strong>Duplicate cross-sell submission</strong> for ${escapeHtml(line.lobLabel)} by ${escapeHtml(sub.producerEmail)}. ` +
                `No new deal was created. This deal already covers it.</p>` +
                lineSummaryHtml(line, carrierText, sub.producerEmail),
            },
            [assoc(existing.id, ASSOC.noteToDeal), assoc(contact.id, ASSOC.noteToContact)],
          );
          results.push({ ...base, status: "duplicate", recordId: existing.id, recordUrl: recordUrl("0-3", existing.id) });
          continue;
        }

        const props: Record<string, string> = {
          dealname: dealName(sub.clientName, line.lobLabel),
          pipeline: route.pipeline,
          dealstage: route.dealstage,
          line_of_business: def.hubspotLob!,
          division: DEAL_DIVISION,
          department: DEAL_DEPARTMENT,
          cross_sell_status: CROSS_SELL_STATUS_INITIAL,
          referring_producer_email: sub.producerEmail,
          quote_requested: line.quoteRequested ? "true" : "false",
        };
        if (def.hubspotContactType) props.type_contact_ = def.hubspotContactType;
        if (owner.ownerId) props.hubspot_owner_id = owner.ownerId;
        if (matched) props.insurance_company = matched.value;
        if (line.premium !== "") props.estimated_premium = String(line.premium);
        if (line.exactDate) props.expiry_date = line.exactDate;
        if (line.renewalMonth) props.renewal_month = MONTH_TO_HUBSPOT[line.renewalMonth];
        if (line.satisfaction) props.cross_sell_satisfaction = line.satisfaction;
        const details = [
          line.carrier && !matched ? `Current carrier: ${line.carrier}` : "",
          line.notes,
        ].filter(Boolean).join("\n\n");
        if (details) props.current_coverage_details = details;

        const assocs: Association[] = [assoc(contact.id, ASSOC.dealToContact)];
        if (company) assocs.push(assoc(company.id, ASSOC.dealToCompany));
        const deal = await api.create("deals", props, assocs);
        results.push({ ...base, recordId: deal.id, recordUrl: recordUrl("0-3", deal.id) });
      } else {
        const subject = taskSubject(sub.clientName, line.lobLabel);
        const dup = await api.search("tasks", {
          filterGroups: [
            {
              filters: [
                { propertyName: "hs_task_subject", operator: "EQ", value: subject },
                { propertyName: "hs_createdate", operator: "GTE", value: windowStart },
                { propertyName: "associations.contact", operator: "EQ", value: contact.id },
              ],
            },
          ],
          properties: ["hs_task_subject", "hs_task_status"],
          limit: 1,
        });
        if (dup.results[0]) {
          const existing = dup.results[0];
          await api.create(
            "notes",
            {
              hs_timestamp: now.toISOString(),
              hs_note_body:
                `<p><strong>Duplicate cross-sell submission</strong> for ${escapeHtml(line.lobLabel)} by ${escapeHtml(sub.producerEmail)}. ` +
                `Task "${escapeHtml(subject)}" already exists, so no new task was created.</p>` +
                lineSummaryHtml(line, carrierText, sub.producerEmail),
            },
            [assoc(contact.id, ASSOC.noteToContact)],
          );
          results.push({ ...base, status: "duplicate", recordId: existing.id, recordUrl: contact.url });
          continue;
        }

        const props: Record<string, string> = {
          hs_task_subject: subject,
          hs_task_body: lineSummaryHtml(line, carrierText, sub.producerEmail),
          hs_timestamp: addBusinessDays(now, 2).toISOString(),
          hs_task_status: "NOT_STARTED",
          hs_task_type: "TODO",
          hs_task_priority: line.satisfaction === "Actively Looking" || line.quoteRequested ? "HIGH" : "MEDIUM",
        };
        if (owner.ownerId) props.hubspot_owner_id = owner.ownerId;
        const assocs: Association[] = [assoc(contact.id, ASSOC.taskToContact)];
        if (company) assocs.push(assoc(company.id, ASSOC.taskToCompany));
        const task = await api.create("tasks", props, assocs);
        results.push({ ...base, recordId: task.id, recordUrl: contact.url });
      }
    } catch (e) {
      results.push({ ...base, status: "error", error: describeError(e) });
    }
  }

  // 4. One summary note on the contact for the whole submission.
  try {
    const items = sub.lines
      .map((line, i) => {
        const r = results[i];
        const matched = line.carrier ? matchCarrier(line.carrier, carriers) : null;
        const status =
          r?.status === "created" ? (r.kind === "deal" ? "Deal created" : "Task created")
          : r?.status === "duplicate" ? "Duplicate, existing record kept"
          : `Failed: ${r?.error ?? "unknown"}`;
        return `<li><strong>${escapeHtml(line.lobLabel)}</strong> (${escapeHtml(status)})<br>${lineSummaryHtml(line, matched?.label ?? line.carrier, sub.producerEmail)}</li>`;
      })
      .join("");
    const noteAssocs = [assoc(contact.id, ASSOC.noteToContact)];
    if (company) noteAssocs.push(assoc(company.id, ASSOC.noteToCompany));
    await api.create(
      "notes",
      {
        hs_timestamp: now.toISOString(),
        hs_note_body:
          `<p><strong>Cross-sell intake</strong> from ${escapeHtml(sub.producerEmail)}. ` +
          `${sub.lines.length} line${sub.lines.length === 1 ? "" : "s"} logged.</p><ul>${items}</ul>`,
      },
      noteAssocs,
    );
  } catch (e) {
    warnings.push(`The summary note could not be added to the contact: ${describeError(e)}`);
  }

  return {
    ok: results.every((r) => r.status !== "error"),
    contact,
    company,
    lines: results,
    warnings,
  };
}
