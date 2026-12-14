import { Icon } from "./Icon";

// Call script for a producer on a live call. Plain, short, no filler.
const SCRIPT: { title: string; text: string }[] = [
  {
    title: "Opener",
    text: "While I've got you, let me take a quick look at everything on your account. I want to make sure nothing's about to lapse and that you're not paying more than you should anywhere.",
  },
  {
    title: "Short opener",
    text: "Quick one before we wrap up. What else do you have coverage on right now, and when does it renew?",
  },
  {
    title: "Ask for the X-date",
    text: "Do you know roughly when that renews? Doesn't need to be exact. A month is fine, and I'll follow up closer to the date.",
  },
  {
    title: "If they push back",
    text: "No pressure, I'm not quoting anything today. I just want it on file so I can reach out at the right time instead of guessing.",
  },
  {
    title: "If they still push back",
    text: "That's fine. If anything changes before then, or you want me to take a look, let me know.",
  },
];

export function WordsPanel() {
  return (
    <details className="words">
      <summary>
        <span>
          Need the words?
          <span className="sub">Five lines for a live call</span>
        </span>
        <span className="chev"><Icon name="chevronDown" /></span>
      </summary>
      <div className="script">
        {SCRIPT.map((s) => (
          <div key={s.title}>
            <h3>{s.title}</h3>
            <p>{s.text}</p>
          </div>
        ))}
      </div>
    </details>
  );
}
