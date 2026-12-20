import { describeError } from "@/lib/mls/write-errors";

/** What the query returns, or null (and a line in the log) when it fails: the file goes out without it. */
export async function loadOrNull<T>(what: string, query: () => Promise<T>): Promise<T | null> {
  try {
    return await query();
  } catch (err) {
    console.error(`${what} couldn't be loaded: ${describeError(err)}`);
    return null;
  }
}
