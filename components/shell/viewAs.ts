/** Admin "view as producer" state the shell renders. Pages build it on the server. */
export interface ShellView {
  producers: { email: string; name: string }[];
  /** The producer being viewed, or null for the admin's own view. */
  subject: string | null;
  subjectName: string | null;
}

/** Pages that follow ?as=. Intake and the report always act as the signed-in person. */
export const VIEW_AS_PATHS = ["/", "/book", "/buddy", "/service"];

/** Adds ?as= to a view-as page link. Other links pass through unchanged. */
export function withAs(href: string, as: string | null | undefined): string {
  if (!as) return href;
  const [path, query = ""] = href.split("?");
  if (!VIEW_AS_PATHS.includes(path)) return href;
  const q = new URLSearchParams(query);
  q.set("as", as);
  return `${path}?${q.toString()}`;
}
