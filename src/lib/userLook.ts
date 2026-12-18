import { cache } from "react";
import { viewer } from "./auth";
import { getPrefs } from "./auth/users";
import type { UserPrefs } from "./config/schema";
import { withPrefs, type LookSettings } from "./look";

/** The signed-in viewer's own look, once per request (empty when signed out). */
export const viewerPrefs = cache(async (): Promise<UserPrefs> => {
  const v = await viewer();
  return v.user ? getPrefs(v.user.id) : {};
});

/** The settings as this viewer sees them: the global look with theirs on top. */
export async function personal<S extends LookSettings>(settings: S): Promise<S> {
  return withPrefs(settings, await viewerPrefs());
}
