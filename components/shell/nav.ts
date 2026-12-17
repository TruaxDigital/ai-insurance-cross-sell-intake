/** Main destinations, shared by the sidebar, the tablet bar and the command bar. */
export type NavKey = "today" | "intake" | "book" | "buddy" | "service" | "report";

export interface NavItem {
  key: NavKey;
  href: string;
  label: string;
  /** Short label for the tablet bottom bar. */
  short: string;
  icon: string;
  /** Words the command bar also matches on. */
  keywords: string;
}

export const NAV: NavItem[] = [
  { key: "today", href: "/", label: "Today", short: "Today", icon: "home", keywords: "home brief morning next actions pace x-dates" },
  { key: "intake", href: "/intake", label: "New intake", short: "Intake", icon: "pencil", keywords: "log lines x-date cross-sell client submit" },
  { key: "book", href: "/book", label: "My book", short: "Book", icon: "chart", keywords: "plan scorecard targets today list deals leads" },
  { key: "service", href: "/service", label: "Service desk", short: "Service", icon: "clipboard", keywords: "ticket service request csr endorsement billing cancellation documents" },
  { key: "buddy", href: "/buddy", label: "Ask Scout", short: "Scout", icon: "chat", keywords: "scout chat assistant question broker buddy" },
  { key: "report", href: "/report", label: "Industry report", short: "Report", icon: "doc", keywords: "pdf prospect industry report" },
];
