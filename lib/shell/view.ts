import "server-only";
import { listProducers, type Viewer } from "../book/viewer";
import type { ShellView } from "@/components/shell/viewAs";

/**
 * What the shell needs for "view as producer". Only admins get a picker.
 * A failed owner lookup leaves the picker empty instead of breaking the page.
 */
export async function shellView(viewer: Viewer): Promise<ShellView | undefined> {
  if (!viewer.admin) return undefined;
  const producers = await listProducers().catch(() => []);
  const subject = viewer.viewingOther ? viewer.subject : null;
  const subjectName = subject ? producers.find((p) => p.email === subject)?.name ?? subject : null;
  return { producers: producers.filter((p) => p.email !== viewer.me), subject, subjectName };
}
