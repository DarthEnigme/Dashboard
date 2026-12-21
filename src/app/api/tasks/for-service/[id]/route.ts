import { NextResponse } from "next/server";
import { seeFilter } from "@/lib/auth";
import { findService } from "@/lib/config/lookup";
import { tasksForService } from "@/lib/tasks/store";
import { guard } from "../../_shared";

export const dynamic = "force-dynamic";

/** Your open tasks about a service, for its page (only to someone with the task boards who can see the service). */
export const GET = guard<{ id: string }>(async ({ params, user }) => {
  const id = decodeURIComponent(params.id);
  if (!(await findService(id, await seeFilter()))) return NextResponse.json({ error: "No such service" }, { status: 404 });
  return NextResponse.json(tasksForService(user.id, id));
});
