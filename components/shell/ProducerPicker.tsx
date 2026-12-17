import type { ShellView } from "./viewAs";

/**
 * Admin-only "View as" picker. A plain GET form, so it works by keyboard and
 * without script: choose a producer, then Show. Pages outside Today, My book
 * and Scout send you to Today.
 */
export function ProducerPicker({ view, path, where = "sidebar" }: { view: ShellView; path: string; where?: "sidebar" | "bar" }) {
  const action = ["/", "/book", "/buddy"].includes(path) ? path : "/";
  const id = where === "sidebar" ? "sb-as" : "bar-as";
  return (
    <form className={where === "sidebar" ? "viewas sb-viewas" : "viewas bar-viewas"} method="get" action={action}>
      <label htmlFor={id}>View as</label>
      <div className="viewas-row">
        <select id={id} name="as" defaultValue={view.subject ?? ""}>
          <option value="">Me</option>
          {view.subject && !view.producers.some((p) => p.email === view.subject) && (
            <option value={view.subject}>{view.subjectName ?? view.subject}</option>
          )}
          {view.producers.map((p) => (
            <option key={p.email} value={p.email}>{p.name}</option>
          ))}
        </select>
        <button type="submit">Show</button>
      </div>
    </form>
  );
}

/** The strip across the top of the page while an admin views someone else. */
export function ViewAsStrip({ view, path }: { view: ShellView; path: string }) {
  if (!view.subject) return null;
  const back = ["/", "/book", "/buddy"].includes(path) ? path : "/";
  return (
    <div className="viewas-strip" role="status">
      <span>
        Viewing as <b>{view.subjectName ?? view.subject}</b>. Read only.
      </span>
      <a href={back}>Back to my view</a>
    </div>
  );
}
