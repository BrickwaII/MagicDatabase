import { revalidateTag } from "next/cache";

/**
 * After a save: drop the pages this visitor's phone is holding, so they see
 * their change straight away. The sheet tabs that were written are cleared by
 * the save itself (see onWrite in lib/data.ts), and every other tab stays cached.
 *
 * Don't use revalidatePath for this: it also throws away every cached sheet tab,
 * so the next few pages would read the whole Google Sheet again. Nothing is
 * cached under this tag; using one is what tells Next.js to refresh the visitor's pages.
 */
export function refreshPages() {
  revalidateTag("pages");
}
