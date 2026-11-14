import { getSessionUser } from "@/lib/auth";
import { createBoard, listMyBoards } from "@/lib/boards";
import { AppError } from "@/lib/errors";
import { fail, ok, readJson } from "@/lib/http";
import { normalizeAgreementText } from "@/lib/scoring";

export async function GET() {
  try {
    const user = await getSessionUser();
    if (!user) throw new AppError("UNAUTHORIZED", "请先登录");
    const boards = await listMyBoards(user.id);
    return ok({ boards });
  } catch (error) {
    return fail(error);
  }
}

export async function POST(request: Request) {
  try {
    const user = await getSessionUser();
    if (!user) throw new AppError("UNAUTHORIZED", "请先登录");
    const body = await readJson(request);
    const board = await createBoard(user.id, {
      name: String(body.name ?? ""),
      playerA: String(body.playerA ?? ""),
      playerB: String(body.playerB ?? ""),
      targetScore: Number(body.targetScore),
      bestOf: Number(body.bestOf),
      firstServer: body.firstServer === "B" ? "B" : "A",
      requireConfirm: body.requireConfirm !== false,
      restSeconds: Number(body.restSeconds),
      winnerReward: normalizeAgreementText(body.winnerReward, "胜者奖励"),
      loserPenalty: normalizeAgreementText(body.loserPenalty, "败者惩罚"),
    }, user.name);
    return ok({ board }, 201);
  } catch (error) {
    return fail(error);
  }
}
