import { BrokerBuddy } from "./BrokerBuddy";
import { Icon } from "./Icon";
import { NAV, type NavKey } from "./shell/nav";
import { CommandBar, CommandBarButton } from "./shell/CommandBar";

function initials(email: string) {
  const name = email.split("@")[0].replace(/[^a-z.]/gi, " ").split(/[ .]+/).filter(Boolean);
  return ((name[0]?.[0] ?? "") + (name[1]?.[0] ?? "")).toUpperCase() || "AI";
}

/**
 * Staff app shell: a fixed sidebar on laptops, a top bar plus bottom tab bar on
 * tablets and phones, and the Ctrl K command bar. Same export and props as the
 * old header, so pages render it the same way. Real 2026 white lockup only.
 */
export function TopBar({ email, current }: { email: string; current?: NavKey }) {
  return (
    <>
      <a className="skip-link" href="#main">Skip to content</a>

      <aside className="sidebar" aria-label="App">
        <a href="/" className="sb-brand"><img src="/logo-white.svg" alt="Ai Insurance Organization" width={123} height={40} /></a>
        <CommandBarButton className="sb-search" />
        <nav aria-label="Main">
          <ul className="sb-nav">
            {NAV.map((n) => (
              <li key={n.key}>
                <a href={n.href} aria-current={current === n.key ? "page" : undefined}>
                  <Icon name={n.icon} />
                  <span>{n.label}</span>
                </a>
              </li>
            ))}
          </ul>
        </nav>
        <div className="sb-foot">
          <div className="sb-me">
            <span className="avatar" aria-hidden="true">{initials(email)}</span>
            <span className="sb-email" title={email}>{email}</span>
          </div>
          <a className="sb-signout" href="/api/auth/signout"><Icon name="logout" size={18} /><span>Sign out</span></a>
          <div className="sb-buddy"><BrokerBuddy size={28} className="buddy-head" /><span>Broker Buddy is on</span></div>
        </div>
      </aside>

      <header className="mbar">
        <a href="/" className="mbar-brand"><img src="/logo-white.svg" alt="Ai Insurance Organization" width={98} height={32} /></a>
        <CommandBarButton className="mbar-search" compact />
        <span className="mbar-out" title={email}><span className="avatar" aria-hidden="true">{initials(email)}</span><span className="sr-only">Signed in as {email}</span></span>
      </header>

      <nav className="tabbar" aria-label="Main, tablet">
        {NAV.map((n) => (
          <a key={n.key} href={n.href} aria-current={current === n.key ? "page" : undefined}>
            <Icon name={n.icon} />
            <span>{n.short}</span>
          </a>
        ))}
      </nav>

      <CommandBar />
      <span id="main" tabIndex={-1} className="main-anchor" />
    </>
  );
}
