import Link from "next/link";
import { BrokerBuddy } from "./BrokerBuddy";
import { Icon } from "./Icon";
import { NAV, type NavKey } from "./shell/nav";
import { CommandBar, CommandBarButton } from "./shell/CommandBar";
import { ProducerPicker, ViewAsStrip } from "./shell/ProducerPicker";
import { withAs, type ShellView } from "./shell/viewAs";
import { InstallButton } from "./shell/InstallButton";

function initials(email: string) {
  const name = email.split("@")[0].replace(/[^a-z.]/gi, " ").split(/[ .]+/).filter(Boolean);
  return ((name[0]?.[0] ?? "") + (name[1]?.[0] ?? "")).toUpperCase() || "AI";
}

/**
 * Staff app shell: a fixed sidebar on laptops, a top bar plus bottom tab bar on
 * tablets and phones, and the Ctrl K command bar. Same export and props as the
 * old header, so pages render it the same way. Real 2026 white lockup only.
 * An empty email renders the loading version used by the route skeletons.
 */
export function TopBar({ email, current, view }: { email: string; current?: NavKey; view?: ShellView }) {
  const as = view?.subject ?? null;
  const path = NAV.find((n) => n.key === current)?.href ?? "/";
  return (
    <>
      <a className="skip-link" href="#main">Skip to content</a>

      <aside className="sidebar" aria-label="App">
        <Link href={withAs("/", as)} className="sb-brand"><img src="/logo-white.svg" alt="Ai Insurance Organization" width={123} height={40} /></Link>
        <CommandBarButton className="sb-search" />
        <nav aria-label="Main">
          <ul className="sb-nav">
            {NAV.map((n) => (
              <li key={n.key}>
                <Link href={withAs(n.href, as)} aria-current={current === n.key ? "page" : undefined}>
                  <Icon name={n.icon} />
                  <span>{n.label}</span>
                </Link>
              </li>
            ))}
          </ul>
        </nav>
        <div className="sb-foot">
          {view && <ProducerPicker view={view} path={path} />}
          {email ? (
            <div className="sb-me">
              <span className="avatar" aria-hidden="true">{initials(email)}</span>
              <span className="sb-email" title={email}>{email}</span>
            </div>
          ) : (
            <div className="sb-me" aria-hidden="true"><span className="avatar skel-dark" /><span className="skel-line skel-dark" style={{ width: 140 }} /></div>
          )}
          <InstallButton className="sb-signout sb-install" />
          <a className="sb-signout" href="/api/auth/signout"><Icon name="logout" size={18} /><span>Sign out</span></a>
          <div className="sb-buddy"><BrokerBuddy size={28} className="buddy-head" /><span>Scout is on</span></div>
        </div>
      </aside>

      <header className="mbar">
        <Link href={withAs("/", as)} className="mbar-brand"><img src="/logo-white.svg" alt="Ai Insurance Organization" width={98} height={32} /></Link>
        <CommandBarButton className="mbar-search" compact />
        {email ? (
          <span className="mbar-out" title={email}><span className="avatar" aria-hidden="true">{initials(email)}</span><span className="sr-only">Signed in as {email}</span></span>
        ) : (
          <span className="mbar-out" aria-hidden="true"><span className="avatar skel-dark" /></span>
        )}
      </header>

      <nav className="tabbar" aria-label="Main, tablet">
        {NAV.map((n) => (
          <Link key={n.key} href={withAs(n.href, as)} aria-current={current === n.key ? "page" : undefined}>
            <Icon name={n.icon} />
            <span>{n.short}</span>
          </Link>
        ))}
      </nav>

      <CommandBar as={as} />
      <span id="main" tabIndex={-1} className="main-anchor" />
      {view && (
        <div className="viewas-wrap">
          <div className="viewas-m"><ProducerPicker view={view} path={path} where="bar" /></div>
          <ViewAsStrip view={view} path={path} />
        </div>
      )}
    </>
  );
}
