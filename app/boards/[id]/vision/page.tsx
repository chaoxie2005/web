import { notFound } from "next/navigation";

import { VisionConsole } from "@/components/vision-console";
import { getSessionUser } from "@/lib/auth";
import { getBoardRecord } from "@/lib/boards";

export const dynamic = "force-dynamic";

export default async function VisionPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [user, board] = await Promise.all([getSessionUser(), getBoardRecord(id)]);
  if (!board || !user || board.ownerId !== user.id || board.archivedAt) notFound();
  return <VisionConsole boardId={id} boardName={board.name} playerA={board.playerA} playerB={board.playerB} />;
}
