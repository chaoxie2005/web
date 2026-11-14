import { notFound } from "next/navigation";

import { BoardController } from "@/components/board-controller";
import { getSessionUser } from "@/lib/auth";
import { getBoardRecord } from "@/lib/boards";

export const dynamic = "force-dynamic";

export default async function BoardPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const record = await getBoardRecord(id);
  if (!record) notFound();

  const user = await getSessionUser();
  const { ownerId: _ownerId, ...snapshot } = record;

  return (
    <BoardController
      initial={snapshot}
      canEdit={Boolean(user && user.id === record.ownerId && !record.archivedAt)}
      canRestore={Boolean(user && user.id === record.ownerId)}
      archived={Boolean(record.archivedAt)}
    />
  );
}
