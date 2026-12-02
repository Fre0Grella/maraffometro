import type { Context } from "hono";
import { fail } from "./errors";

/**
 * The zod-validator hook every route uses: a failure becomes the same
 * `{ error, message }` shape every other refusal has.
 */
export const invalid = (
  result: { success: boolean; error?: { issues: readonly { message: string; path: readonly PropertyKey[] }[] } },
  c: Context,
) => {
  if (result.success) return;
  const issue = result.error?.issues[0];
  return fail(c, "invalid_request", issue ? `${issue.path.join(".") || "body"}: ${issue.message}` : undefined);
};
