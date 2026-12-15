import { BrokerBuddy } from "./BrokerBuddy";

/** Staff header. Real 2026 white lockup from the brand folder. Never redraw the logo. */
export function TopBar({ email, current }: { email: string; current?: "intake" | "book" | "buddy" | "report" }) {
  const link = (href: string, key: typeof current, text: string) => (
    <a href={href} aria-current={current === key ? "page" : undefined}>{text}</a>
  );
  return (
    <header className="topbar">
      <div className="topbar-inner">
        <a href="/" className="brand-link"><img src="/logo-white.svg" alt="Ai Insurance Organization" width={123} height={40} /></a>
        <nav className="who" aria-label="Main">
          <BrokerBuddy size={32} className="buddy-head" />
          {link("/", "intake", "Intake")}
          {link("/book", "book", "My book")}
          {link("/buddy", "buddy", "Ask Buddy")}
          {link("/report", "report", "Industry report")}
          <span>{email}</span>
          <a href="/api/auth/signout">Sign out</a>
        </nav>
      </div>
    </header>
  );
}
