import { route } from "@/lib/auth/route";

export { bad, body } from "@/lib/api";

export const guard = route.permission("travel", "the travel log");
