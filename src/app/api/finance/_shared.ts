import { route } from "@/lib/auth/route";

export { bad } from "@/lib/api";
export { isDate } from "@/lib/clean";

/** Finance is personal: every route needs the finance permission. */
export const guard = route.permission("finance");
