import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Privacy policy | Producer Portal",
  robots: { index: false, follow: false },
};

export default function Privacy() {
  return (
    <main className="legal">
      <article className="panel">
        <img src="/logo-black.svg" alt="Ai Insurance Organization" width={148} height={48} />
        <h1>Privacy policy</h1>
        <p className="meta">Producer Portal. Last updated December 17, 2026.</p>

        <h2>Who this tool is for</h2>
        <p>
          The Producer Portal is an internal tool for Ai Insurance Organization staff. Only people with a
          getcertain.ca Google Workspace account can sign in. It is not offered to the public.
        </p>

        <h2>What we collect when you sign in</h2>
        <p>
          The tool uses Google sign-in. It receives your name and email address from Google and uses them only to
          confirm you are on the getcertain.ca domain and to show who is signed in. It does not request access to
          your Gmail, Drive, Calendar or contacts.
        </p>

        <h2>What happens to the information you enter</h2>
        <ul>
          <li>Client and coverage details you submit go to the Ai Insurance Organization HubSpot account as contacts, companies, deals, tasks and notes.</li>
          <li>Service requests you send go to the same HubSpot account through the service team&apos;s Producer Form and become service tickets.</li>
          <li>A copy of each submission is kept in the tool&apos;s private database as an audit log.</li>
          <li>Your unsent draft is saved in your own browser so you don&apos;t lose work. Clearing the form removes it.</li>
          <li>The industry report feature sends only the industry and province you pick to an AI research service. It does not send client names or contact details.</li>
        </ul>

        <h2>What we don&apos;t do</h2>
        <ul>
          <li>We don&apos;t sell or share this information for advertising.</li>
          <li>We don&apos;t use Google user data for anything other than signing you in.</li>
        </ul>

        <h2>Questions</h2>
        <p>
          Contact Ai Insurance Organization through <a href="https://getcertain.ca">getcertain.ca</a>.
        </p>
      </article>
    </main>
  );
}
