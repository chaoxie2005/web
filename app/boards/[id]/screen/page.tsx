import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { BigScreen } from "@/components/big-screen";
import { getSessionUser } from "@/lib/auth";
import { getBoardRecord } from "@/lib/boards";
import { deriveState } from "@/lib/scoring";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const record = await getBoardRecord(id);
  if (!record) return { title: "记分牌不存在" };
  const state = deriveState(record);
  return {
    title: `${state.playerA} ${state.scoreA} : ${state.scoreB} ${state.playerB}`,
    description: `${state.name} · 第 ${Math.min(state.gameNumber, state.bestOf)} 局，局分 ${state.gamesA}:${state.gamesB}`,
    robots: { index: false },
  };
}

export default async function ScreenPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const record = await getBoardRecord(id);
  if (!record) notFound();

  const { ownerId: _ownerId, ...snapshot } = record;
  const user = await getSessionUser();
  const canEdit = Boolean(user && user.id === record.ownerId && !record.archivedAt);

  return <BigScreen initial={snapshot} canEdit={canEdit} />;
}
