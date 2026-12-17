// A trimmed copy of the Producer Service Request render definition, same shape
// as HubSpot's v4 endpoint (read 2026-12-16). Option lists are shortened and
// the account executive names are made up.

const filter = (field: string, values: string[]) => ({
  type: "group",
  branchType: "or",
  filters: [{ type: "group", branchType: "and", filters: [{ type: "filter", moduleId: 1, propertyReference: `0-5/${field}`, operation: { type: "enumeration", operator: "isAnyOf", values } }] }],
});

const opts = (...vs: string[]) => vs.map((v) => ({ label: v, value: v, selected: false }));

export const serviceFormDef = {
  portalId: 44545004,
  form: {
    id: "f7f7a2a5-7174-49aa-8142-22814d87599e",
    type: 0,
    modules: [
      {
        type: "step",
        id: 88,
        modules: [
          { type: "row", id: 77, modules: [{ type: "richText", id: 74, html: "<p><strong>Producer Service Request</strong></p>" }] },
          { type: "row", id: 1, modules: [
            { type: "text", id: 6, label: "Client's First Name", required: true, propertyReference: "0-1/firstname", conditionallyHidden: false },
            { type: "text", id: 5, label: "Client's Last Name", required: true, propertyReference: "0-1/lastname", conditionallyHidden: false },
          ] },
          { type: "email", id: 3, label: "Client's Email", required: true, propertyReference: "0-1/email", conditionallyHidden: false },
          { type: "phoneNumber", id: 4, label: "Client's Phone Number", required: true, propertyReference: "0-1/phone", conditionallyHidden: false },
          { type: "hidden", id: 7, propertyReference: "0-1/hs_lead_status", values: ["Customer"] },
          { type: "hidden", id: 8, propertyReference: "0-1/lead_source", values: ["Service Request"] },
          { type: "hidden", id: 9, propertyReference: "0-5/source_form_type", values: ["Internal Form"] },
        ],
      },
      {
        type: "step",
        id: 89,
        modules: [
          { type: "dropdownSelect", id: 10, label: "Please select a Request Type", required: true, propertyReference: "0-5/request_type", conditionallyHidden: false,
            options: opts("Policy Change", "Document Required", "Billing Issue", "Renewal Request", "Cancellation", "Other") },
          { type: "dropdownSelect", id: 11, label: "Please select your Ticket Type", required: true, propertyReference: "0-5/ticket_type_policy_change", conditionallyHidden: true, controllingRuleIds: [101],
            options: opts("Endorsement – Add or Remove Driver", "Endorsement – Change of Address") },
          { type: "dropdownSelect", id: 12, label: "Please select your Ticket Type", required: true, propertyReference: "0-5/ticket_type_billing_issue", conditionallyHidden: true, controllingRuleIds: [102],
            options: opts("Billing / Payment Issue", "Endorsement – Change of Withdrawal Date", "Refund Request") },
          { type: "date", id: 13, label: "Effective Date of Change", required: true, propertyReference: "0-5/effective_date_of_change_endorsements", conditionallyHidden: true, controllingRuleIds: [101, 103], format: "MM-DD-YYYY" },
          { type: "date", id: 14, label: "Effective Date of Cancellation", required: true, propertyReference: "0-5/cancellation_date", conditionallyHidden: true, controllingRuleIds: [104] },
          { type: "textarea", id: 15, label: "Additional details we should know:", required: true, propertyReference: "0-5/additional_ticket_details", conditionallyHidden: false },
          { type: "file", id: 16, label: "Upload Lost Policy Voucher", required: true, propertyReference: "0-5/file_upload_lpv", conditionallyHidden: true, controllingRuleIds: [104] },
          { type: "file", id: 17, label: "Upload necessary documents:", required: false, propertyReference: "0-5/hs_file_upload", conditionallyHidden: false },
          { type: "text", id: 18, label: "Please enter Policy Number", required: true, propertyReference: "0-5/policy_number", conditionallyHidden: false },
          { type: "dropdownSelect", id: 19, label: "Please select a Policy Type", required: true, propertyReference: "0-5/policy_type", conditionallyHidden: false, options: opts("Commercial", "Personal", "Surety") },
          { type: "text", id: 20, label: "Please provide client's Business / Company name", required: true, propertyReference: "0-5/company_name", conditionallyHidden: true, controllingRuleIds: [105] },
          { type: "dropdownSelect", id: 21, label: "Please select a Line of Business", required: true, propertyReference: "0-5/line_of_business_personal", conditionallyHidden: true, controllingRuleIds: [106],
            options: [{ label: "Auto", value: "AUTO" }, { label: "Homeowners", value: "HOME" }] },
          { type: "dropdownSelect", id: 22, label: "Please select a Line of Business", required: true, propertyReference: "0-5/line_of_business_commercial", conditionallyHidden: true, controllingRuleIds: [107],
            options: [{ label: "General Liability", value: "CGL" }, { label: "Errors & Omissions", value: "EANDO" }] },
          { type: "dropdownSelect", id: 23, label: "Please select an Insurance Company", required: true, propertyReference: "0-5/insurance_company", conditionallyHidden: false,
            options: [{ label: "Intact Insurance", value: "HAL" }, { label: "Aviva", value: "AVIVA" }] },
          { type: "hidden", id: 24, propertyReference: "0-5/division", values: ["Ai Insurance Organization"] },
          { type: "dropdownSelect", id: 25, label: "Submitting Account Executive", required: true, propertyReference: "0-5/account_executive", conditionallyHidden: false,
            options: [{ label: "Producer, Pat", value: "PATP" }, { label: "Sample, Sam", value: "SAMS" }, { label: "Sample, Samantha", value: "SAMA" }] },
          { type: "dropdownSelect", id: 26, label: "Preferred Service Representative (Optional)", required: true, propertyReference: "0-5/account_representative", conditionallyHidden: false,
            options: [{ label: "Rep, Riley", value: "RILR" }] },
        ],
      },
    ],
    logicRules: {
      101: { id: 101, order: 1, action: { type: "showElement" }, filter: filter("request_type", ["Policy Change"]) },
      102: { id: 102, order: 2, action: { type: "showElement" }, filter: filter("request_type", ["Billing Issue"]) },
      103: { id: 103, order: 3, action: { type: "showElement" }, filter: filter("ticket_type_billing_issue", ["Endorsement – Change of Withdrawal Date"]) },
      104: { id: 104, order: 4, action: { type: "showElement" }, filter: filter("request_type", ["Cancellation"]) },
      105: { id: 105, order: 5, action: { type: "showElement" }, filter: filter("policy_type", ["Commercial", "Surety"]) },
      106: { id: 106, order: 6, action: { type: "showElement" }, filter: filter("policy_type", ["Personal"]) },
      107: { id: 107, order: 7, action: { type: "showElement" }, filter: filter("policy_type", ["Commercial"]) },
    },
  },
};
