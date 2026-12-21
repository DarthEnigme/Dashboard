import { guard, reply } from "./_shared";

export const dynamic = "force-dynamic";

/** Your boards, and one of them in full (?board=<id>, else the first): columns, tasks and the labels in use. */
export const GET = guard(async ({ req, user }) => {
  const board = Number(new URL(req.url).searchParams.get("board")) || undefined;
  return reply(user.id, board);
});
