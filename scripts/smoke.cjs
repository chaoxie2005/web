// The previous SQLite-only smoke suite is available via --legacy.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const net = require("node:net");
const { spawn } = require("node:child_process");
const { createLoader } = require("./load-ts.cjs");

const root = path.resolve(__dirname, "..");
const temp = fs.mkdtempSync(path.join(os.tmpdir(), "badminton-smoke-"));
process.env.SQLITE_PATH = path.join(temp, "test.db");
process.env.DEV_DB_PATH = path.join(temp, "unused.json");
process.env.UPLOADS_PATH = path.join(temp, "uploads");
process.env.ADMIN_EMAILS = "admin@example.com";
const sharp = require("sharp");
process.env.NEXT_PUBLIC_SUPABASE_URL = "";
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "";
process.env.SMTP_PASS = "";
const loadTs = createLoader();
const legacy = process.argv.includes("--legacy");
const storage = legacy ? loadTs("lib/dev-store.ts") : null;
const { deriveState, getAgreementOutcome } = loadTs("lib/scoring.ts");

async function freePort() {
  const server = net.createServer();
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  const port = server.address().port;
  await new Promise((resolve) => server.close(resolve));
  return port;
}

async function main() {
  let server;
  let log = "";
  try {
    assert.ok(fs.existsSync(path.join(root, ".next", "BUILD_ID")), "请先运行 npm run build，再运行 npm run smoke");
    const userA = await storage.devCreateGuestUser();
    const userB = await storage.devCreateGuestUser();
    const adminUser = await storage.devCreateEmailUser(
      "admin@example.com",
      "admin-password",
      "管理员",
    );
    const delegatedUser = await storage.devCreateEmailUser(
      "delegate@example.com",
      "delegate-password",
      "受托人",
    );
    const port = await freePort();
    const base = `http://127.0.0.1:${port}`;
    server = spawn(process.execPath, [path.join(root, "node_modules", "next", "dist", "bin", "next"), "start", "--port", String(port), "--hostname", "127.0.0.1"], {
      cwd: root,
      env: { ...process.env, NODE_ENV: "production" },
      stdio: ["ignore", "pipe", "pipe"],
      windowsHide: true,
    });
    let startError;
    server.on("error", (error) => { startError = error; });
    for (const stream of [server.stdout, server.stderr]) stream.on("data", (chunk) => { log = (log + chunk).slice(-16000); });

    let ready = false;
    const deadline = Date.now() + 30_000;
    while (Date.now() < deadline) {
      if (startError) throw startError;
      if (server.exitCode !== null) throw new Error(`测试服务提前退出：${server.exitCode}`);
      try {
        const response = await fetch(base, { signal: AbortSignal.timeout(2000) });
        await response.arrayBuffer();
        if (response.ok) { ready = true; break; }
      } catch {}
      await new Promise((resolve) => setTimeout(resolve, 250));
    }
    assert.ok(ready, "测试服务启动超时");

    let checks = 0;
    async function request(url, { user, method = "GET", body, status = 200 } = {}) {
      const response = await fetch(`${base}${url}`, {
        method,
        redirect: "manual",
        headers: { ...(user ? { Cookie: `bd_dev_uid=${user.id}` } : {}), ...(body === undefined ? {} : { "Content-Type": "application/json" }) },
        body: body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body),
        signal: AbortSignal.timeout(10_000),
      });
      const text = await response.text();
      assert.equal(response.status, status, `${method} ${url}: ${text.slice(0, 300)}`);
      checks += 1;
      return { data: response.headers.get("content-type")?.includes("application/json") ? JSON.parse(text) : text, headers: response.headers };
    }

    await request("/");
    await request("/login");
    await request("/api/boards", { status: 401 });
    for (const next of ["//evil.example", "/\\evil.example", "/a/..//evil.example"]) {
      const redirect = await request(`/login?next=${encodeURIComponent(next)}`, { user: userA, status: 307 });
      assert.equal(redirect.headers.get("location"), "/boards");
    }
    const internal = await request("/login?next=%2Fboards%2Fnew", { user: userA, status: 307 });
    assert.equal(internal.headers.get("location"), "/boards/new");

    // ---- 个人打球日历 ----
    assert.match((await request("/calendar", { user: userA })).data, /打球日历/);
    await request("/api/play-calendar?month=2024-01", { status: 401 });
    await request("/api/play-calendar?month=bad", { user: userA, status: 400 });
    const calendarInput = { playedOn: "2024-01-18", durationMinutes: 90, mood: "good", note: "今天打得顺" };
    const calendarRecord = (await request("/api/play-calendar", { user: userA, method: "POST", body: calendarInput, status: 201 })).data.session;
    assert.equal((await request("/api/play-calendar?month=2024-01", { user: userA })).data.sessions.length, 1);
    await request("/api/play-calendar", { user: userA, method: "POST", body: calendarInput, status: 409 });
    await request(`/api/play-calendar/${calendarRecord.id}`, { user: userB, method: "PATCH", body: calendarInput, status: 404 });
    await request(`/api/play-calendar/${calendarRecord.id}`, { user: userA, method: "PATCH", body: { ...calendarInput, durationMinutes: 120 } });
    await request(`/api/play-calendar/${calendarRecord.id}`, { user: userA, method: "DELETE" });
    assert.equal((await request("/api/play-calendar?month=2024-01", { user: userA })).data.sessions.length, 0);

    for (const body of ["not-json", "", "null", "[]", "42"]) {
      await request("/api/boards", { user: userA, method: "POST", body, status: 400 });
      await request("/api/auth/code", { method: "POST", body, status: 400 });
    }
    const setup = await request("/boards/new", { user: userA });
    assert.match(setup.data, /胜者奖励/);
    assert.match(setup.data, /败者惩罚/);
    for (const body of [{ winnerReward: "奖".repeat(101) }, { loserPenalty: 42 }, { winnerReward: {} }]) {
      await request("/api/boards", { user: userA, method: "POST", body, status: 400 });
    }
    assert.equal((await request("/api/boards", { user: userA })).data.boards.length, 0);
    const created = await request("/api/boards", { user: userA, method: "POST", status: 201, body: { name: "冒烟测试", playerA: "甲", playerB: "乙", targetScore: 21, bestOf: 3, requireConfirm: true, restSeconds: 90, winnerReward: "  优先选场地  ", loserPenalty: "赛后收球" } });
    assert.equal(created.data.board.winnerReward, "优先选场地");
    assert.equal(created.data.board.loserPenalty, "赛后收球");
    assert.equal(created.data.board.restSeconds, 90);
    assert.equal(created.data.board.creatorName, userA.name, "记分牌记录创建者昵称");
    const url = `/api/boards/${created.data.board.id}`;
    const event = (body, status = 200, user = userA) => request(`${url}/events`, { user, method: "POST", body, status });
    const get = async () => (await request(url)).data.board;
    const visionUrl = `${url}/vision`;
    assert.match((await request(`/boards/${created.data.board.id}/vision`, { user: userA })).data, /多机位辅助判分/);
    await request(visionUrl, { status: 401 });
    await request(visionUrl, { user: userB, method: "POST", status: 403 });
    const visionSession = (await request(visionUrl, { user: userA, method: "POST" })).data.session;
    await request(`${visionUrl}/camera`, { method: "POST", body: { inviteToken: "bad", name: "假机位" }, status: 403 });
    const cameraJoin = (await request(`${visionUrl}/camera`, { method: "POST", body: { inviteToken: visionSession.inviteToken, name: "后场手机" }, status: 201 })).data;
    await request(`${visionUrl}/camera`, { status: 403 });
    const cameraPoll = await fetch(`${base}${visionUrl}/camera`, { headers: { Authorization: `Bearer ${cameraJoin.token}` } });
    assert.equal(cameraPoll.status, 200); checks += 1;
    const visionReview = (await request(`${visionUrl}/review`, { user: userA, method: "POST", status: 201 })).data.review;
    const clipForm = new FormData();
    clipForm.set("reviewId", visionReview.id);
    clipForm.set("part", "0");
    clipForm.set("recordedAt", new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString());
    clipForm.set("video", new Blob([Buffer.alloc(512, 1)], { type: "video/webm" }), "test.webm");
    const clipResponse = await fetch(`${base}${visionUrl}/clips`, { method: "POST", headers: { Authorization: `Bearer ${cameraJoin.token}` }, body: clipForm });
    const clipText = await clipResponse.text();
    assert.equal(clipResponse.status, 201, clipText); checks += 1;
    const visionClip = JSON.parse(clipText).clip;
    const duplicateClip = await fetch(`${base}${visionUrl}/clips`, { method: "POST", headers: { Authorization: `Bearer ${cameraJoin.token}` }, body: clipForm });
    assert.equal(duplicateClip.status, 409); assert.equal((await duplicateClip.json()).error, "这段录像已上传"); checks += 1;
    const backfillForm = new FormData();
    backfillForm.set("reviewId", visionReview.id);
    backfillForm.set("part", "1");
    backfillForm.set("recordedAt", new Date().toISOString());
    backfillForm.set("video", new Blob([Buffer.alloc(512, 2)], { type: "video/webm" }), "backfill.webm");
    const backfillResponse = await fetch(`${base}${visionUrl}/clips`, { method: "POST", headers: { Authorization: `Bearer ${cameraJoin.token}` }, body: backfillForm });
    assert.equal(backfillResponse.status, 201); checks += 1;
    assert.equal((await request(visionUrl, { user: userA })).data.reviews[0].clips.length, 2, "首段已提交后可补传第二段，重复请求不产生重复录像");
    await request(`${visionUrl}/clips/${visionClip.id}`, { user: userB, status: 403 });
    const clipRead = await fetch(`${base}${visionUrl}/clips/${visionClip.id}`, { headers: { Cookie: `bd_dev_uid=${userA.id}` } });
    assert.equal(clipRead.status, 200); assert.equal((await clipRead.arrayBuffer()).byteLength, 512); checks += 1;
    const clipRange = await fetch(`${base}${visionUrl}/clips/${visionClip.id}`, { headers: { Cookie: `bd_dev_uid=${userA.id}`, Range: "bytes=0-99" } });
    assert.equal(clipRange.status, 206); assert.equal((await clipRange.arrayBuffer()).byteLength, 100); checks += 1;
    await request(`${visionUrl}/review`, { user: userB, method: "PATCH", body: { reviewId: visionReview.id, decision: "A" }, status: 403 });
    await request(`${visionUrl}/review`, { user: userA, method: "PATCH", body: { reviewId: visionReview.id, decision: "A" } });
    await request(`${visionUrl}/review`, { user: userA, method: "PATCH", body: { reviewId: visionReview.id, decision: "A" } });
    const afterDecision = (await request(visionUrl, { user: userA })).data;
    assert.equal(afterDecision.reviews[0].clips[0].id, visionClip.id, "确认后录像仍出现在列表中");
    const nextVisionReview = (await request(`${visionUrl}/review`, { user: userA, method: "POST", status: 201 })).data.review;
    const nextClipForm = new FormData();
    nextClipForm.set("reviewId", nextVisionReview.id);
    nextClipForm.set("part", "0");
    nextClipForm.set("recordedAt", new Date().toISOString());
    nextClipForm.set("video", new Blob([Buffer.alloc(512, 2)], { type: "video/webm" }), "next.webm");
    const nextClipResponse = await fetch(`${base}${visionUrl}/clips`, { method: "POST", headers: { Authorization: `Bearer ${cameraJoin.token}` }, body: nextClipForm });
    assert.equal(nextClipResponse.status, 201); const nextClip = (await nextClipResponse.json()).clip; checks += 1;
    const allVisionReviews = (await request(visionUrl, { user: userA })).data.reviews;
    assert.equal(allVisionReviews.length, 2, "新复核后仍列出旧录像");
    assert.equal(allVisionReviews[0].clips[0].id, nextClip.id);
    assert.equal(allVisionReviews[1].clips[0].id, visionClip.id);
    const oldClipRead = await fetch(`${base}${visionUrl}/clips/${visionClip.id}`, { headers: { Cookie: `bd_dev_uid=${userA.id}` } });
    assert.equal(oldClipRead.status, 200); assert.equal((await oldClipRead.arrayBuffer()).byteLength, 512); checks += 1;
    await request(`${visionUrl}/review`, { user: userA, method: "PATCH", body: { reviewId: nextVisionReview.id, decision: "unknown" } });
    assert.equal((await get()).events.length, 1, "重复复核不会重复加分");
    await event({ type: "undo" });
    await request(visionUrl, { user: userA, method: "DELETE" });
    await request(`${visionUrl}/clips/${visionClip.id}`, { user: userA, status: 404 });
    await request(url, { user: userB, method: "PATCH", body: { winnerReward: "其他奖励" }, status: 403 });
    await request(url, { user: userA, method: "PATCH", body: { winnerReward: "", loserPenalty: "" } });
    assert.equal((await get()).winnerReward, "");
    await request(url, { user: userA, method: "PATCH", body: { winnerReward: "优先选场地", loserPenalty: "赛后收球" } });
    await request(url, { user: userA, method: "PATCH", body: { requireConfirm: false } });
    await request(url, { user: userA, method: "PATCH", body: { requireConfirm: true } });
    for (let point = 0; point < 21; point += 1) await event({ type: "point", player: "A" });
    const pending = await get();
    assert.deepEqual(deriveState(pending).pendingGame, { a: 21, b: 0, winner: "A" });
    await request(url, { user: userA, method: "PATCH", body: { restSeconds: 45 } });
    assert.equal((await get()).restSeconds, 45);
    await request(url, { user: userA, method: "PATCH", body: { requireConfirm: false }, status: 400 });
    await request(url, { user: userA, method: "PATCH", body: { winnerReward: "改奖品" }, status: 400 });
    await request(url, { user: userA, method: "PATCH", body: { loserPenalty: "" }, status: 400 });
    assert.deepEqual((await get()).events, pending.events);
    assert.equal((await get()).winnerReward, "优先选场地");
    await event({ type: "point", player: "B" }, 409);
    await event({ type: "confirm" }, 403, userB);
    await event({ type: "confirm" });
    assert.equal(deriveState(await get()).gamesA, 1);
    await request(url, { user: userA, method: "PATCH", body: { name: "改名成功" } });
    assert.equal(deriveState(await get()).gamesA, 1);
    await event({ type: "card", player: "A", color: "yellow" });
    await event({ type: "point", player: "B" });
    assert.equal(deriveState(await get()).scoreB, 1);
    await event({ type: "undo" });
    const undone = deriveState(await get());
    assert.equal(undone.scoreB, 0);
    assert.equal(undone.yellowA, 1);
    await request(url, { user: userB, method: "DELETE", status: 403 });
    const screen = await request(`/boards/${created.data.board.id}/screen`);
    assert.match(screen.data, /优先选场地/);
    assert.match(screen.data, /赛后收球/);
    await event({ type: "finish" });
    const manual = deriveState(await get());
    assert.equal(manual.status, "finished");
    assert.equal(getAgreementOutcome(manual), null);
    const manualPage = await request(`/boards/${created.data.board.id}`, { user: userA });
    assert.match(manualPage.data, /本次不自动判定奖惩/);
    assert.doesNotMatch(manualPage.data, /甲 的奖励/);
    await request(url, { user: userA, method: "DELETE" });
    assert.ok((await get()).archivedAt);
    assert.equal((await request("/api/boards", { user: userA })).data.boards.length, 0);
    await event({ type: "undo" }, 409);
    await request(`${url}/restore`, { user: userB, method: "POST", status: 403 });
    await request(`${url}/restore`, { user: userA, method: "POST" });
    assert.equal((await get()).archivedAt, null);
    assert.equal((await get()).loserPenalty, "赛后收球");
    assert.equal((await request("/api/boards", { user: userA })).data.boards.length, 1);

    const purgeTarget = (await request("/api/boards", { user: userA, method: "POST", status: 201, body: { playerA: "甲", playerB: "乙", targetScore: 21, bestOf: 3, requireConfirm: false } })).data.board;
    const purgeUrl = `/api/boards/${purgeTarget.id}/purge`;
    await request(purgeUrl, { user: userA, method: "POST", status: 400 });
    await request(`/api/boards/${purgeTarget.id}`, { user: userA, method: "DELETE" });
    await request(purgeUrl, { user: userB, method: "POST", status: 403 });
    await request(purgeUrl, { user: userA, method: "POST" });
    await request(`/api/boards/${purgeTarget.id}`, { user: userA, status: 404 });
    await request(`/api/boards/${purgeTarget.id}/restore`, { user: userA, method: "POST", status: 404 });

    const finalBoard = (await request("/api/boards", { user: userA, method: "POST", status: 201, body: { playerA: "甲", playerB: "乙", targetScore: 1, bestOf: 1, requireConfirm: true, winnerReward: "选下场搭档", loserPenalty: "整理球网" } })).data.board;
    const finalUrl = `/api/boards/${finalBoard.id}`;
    const finalEvent = (body) => request(`${finalUrl}/events`, { user: userA, method: "POST", body });
    await finalEvent({ type: "point", player: "A" });
    await finalEvent({ type: "point", player: "A" });
    const pendingFinal = (await request(finalUrl)).data.board;
    assert.equal(getAgreementOutcome(deriveState(pendingFinal)), null);
    const pendingPage = await request(`/boards/${finalBoard.id}`, { user: userA });
    assert.match(pendingPage.data, /胜者奖励/);
    assert.doesNotMatch(pendingPage.data, /甲 的奖励/);
    await finalEvent({ type: "confirm" });
    assert.deepEqual(getAgreementOutcome(deriveState((await request(finalUrl)).data.board)), { winner: "A", loser: "B" });
    for (const page of [`/boards/${finalBoard.id}`, `/boards/${finalBoard.id}/screen`]) {
      const resultPage = await request(page, { user: userA });
      assert.match(resultPage.data, /甲 的奖励/);
      assert.match(resultPage.data, /乙 的惩罚/);
    }
    await finalEvent({ type: "undo" });
    assert.equal(getAgreementOutcome(deriveState((await request(finalUrl)).data.board)), null);
    const undonePage = await request(`/boards/${finalBoard.id}/screen`);
    assert.doesNotMatch(undonePage.data, /甲 的奖励/);
    await finalEvent({ type: "confirm" });
    assert.deepEqual(getAgreementOutcome(deriveState((await request(finalUrl)).data.board)), { winner: "A", loser: "B" });

    // ---- 论坛 ----
    assert.deepEqual((await request("/api/forum/threads")).data.threads, []);
    await request("/api/forum/threads", { method: "POST", body: { title: "约球", content: "今晚 8 点 3 号场" }, status: 401 });
    await request("/api/forum/threads", { user: userA, method: "POST", body: { title: "", content: "内容" }, status: 400 });
    await request("/api/forum/threads", { user: userA, method: "POST", body: { title: "标".repeat(61), content: "内容" }, status: 400 });
    await request("/api/forum/threads", { user: userA, method: "POST", body: { title: "约球", content: "内".repeat(2001) }, status: 400 });
    const thread = (await request("/api/forum/threads", { user: userA, method: "POST", status: 201, body: { title: "  今晚约球  ", content: "8 点 3 号场，水平 4.0 以上" } })).data.thread;
    assert.equal(thread.title, "今晚约球");
    const threadB = (await request("/api/forum/threads", { user: userB, method: "POST", status: 201, body: { title: "装备讨论", content: "新手拍怎么选" } })).data.thread;
    const allThreads = (await request("/api/forum/threads")).data.threads;
    assert.equal(allThreads.length, 2);
    assert.equal(allThreads[0].id, threadB.id, "列表按发布时间倒序，新帖在前");
    assert.equal(allThreads[1].id, thread.id);
    assert.equal(allThreads[1].replyCount, 0);
    assert.match(allThreads[1].authorName, /.+/);
    const searched = (await request(`/api/forum/threads?q=${encodeURIComponent("约球")}`)).data.threads;
    assert.deepEqual(searched.map((t) => t.id), [thread.id]);
    const forumPage = await request("/forum");
    assert.match(forumPage.data, /今晚约球/);
    assert.match(forumPage.data, /装备讨论/);
    await request("/api/forum/threads/does-not-exist", { status: 404 });
    await request(`/api/forum/threads/${thread.id}`, { user: userB, method: "DELETE", status: 403 });
    const commentUrl = `/api/forum/threads/${thread.id}/comments`;
    await request(commentUrl, { user: userB, method: "POST", body: { content: "   " }, status: 400 });
    const c1 = (await request(commentUrl, { user: userB, method: "POST", status: 201, body: { content: "去，算我一个" } })).data.comment;
    assert.equal(c1.parentId, null);
    const c2 = (await request(commentUrl, { user: userA, method: "POST", status: 201, body: { content: "欢迎", parentId: c1.id } })).data.comment;
    assert.equal(c2.parentId, c1.id);
    assert.equal(c2.parentAuthorName, userB.name);
    const c3 = (await request(commentUrl, { user: userB, method: "POST", status: 201, body: { content: "收到", parentId: c2.id } })).data.comment;
    assert.equal(c3.parentId, c1.id, "回复子楼应挂到顶层评论下（楼中楼最多两层）");
    assert.equal(c3.parentAuthorName, userB.name);
    const threadAfterComments = (await request(`/api/forum/threads/${thread.id}`)).data.thread;
    assert.equal(threadAfterComments.replyCount, 3);
    const threadPage = await request(`/forum/${thread.id}`);
    assert.match(threadPage.data, /今晚约球/);
    assert.match(threadPage.data, /算我一个/);
    assert.match(threadPage.data, /收到/);
    const likeUrl = `/api/forum/threads/${thread.id}/like`;
    const liked = (await request(likeUrl, { user: userB, method: "POST" })).data.thread;
    assert.equal(liked.likeCount, 1);
    assert.deepEqual(liked.likedBy, [userB.id]);
    const unlike = (await request(likeUrl, { user: userB, method: "POST" })).data.thread;
    assert.equal(unlike.likeCount, 0);
    await request(likeUrl, { method: "POST", status: 401 });
    await request(`${commentUrl}?commentId=${c1.id}`, { user: userA, method: "DELETE", status: 403 });
    await request(`${commentUrl}?commentId=missing`, { user: userB, method: "DELETE", status: 404 });
    await request(`${commentUrl}`, { user: userB, method: "DELETE", status: 400 });
    await request(`${commentUrl}?commentId=${c1.id}`, { user: userB, method: "DELETE" });
    const commentsAfterDelete = (await request(commentUrl)).data.comments;
    assert.equal(commentsAfterDelete.length, 0, "删除父评论应连带它的子楼");
    const threadAfterDelete = (await request(`/api/forum/threads/${thread.id}`)).data.thread;
    assert.equal(threadAfterDelete.replyCount, 0, "删除评论后回复数同步归零");
    await request(`/api/forum/threads/${threadB.id}/comments`, { user: userA, method: "POST", body: { content: "外".repeat(501) }, status: 400 });
    const otherPage = await request(`/forum/${threadB.id}`);
    assert.match(otherPage.data, /装备讨论/);
    await request(`/api/forum/threads/${threadB.id}`, { user: userB, method: "DELETE" });
    await request(`/api/forum/threads/${threadB.id}`, { status: 404 });
    await request(`/forum/${threadB.id}`, { status: 404 });
    const afterDeleteList = (await request("/api/forum/threads")).data.threads;
    assert.deepEqual(afterDeleteList.map((t) => t.id), [thread.id]);

    // ---- 约球权限和状态 ----
    const meetupInput = { startAt: new Date(Date.now() + 86_400_000).toISOString(), venue: "测试球馆", gameType: "doubles", skillLevel: "不限", spotsTotal: 2, feeNote: "AA" };
    await request("/api/forum/threads", { user: userA, method: "POST", body: { title: "游客约球", content: "", meetup: meetupInput }, status: 403 });
    const meetupThread = (await request("/api/forum/threads", { user: adminUser, method: "POST", status: 201, body: { title: "周末约球", content: "", meetup: meetupInput } })).data.thread;
    const signupUrl = `/api/forum/threads/${meetupThread.id}/signup`;
    await request(signupUrl, { user: userA, method: "POST", status: 403 });
    await request(signupUrl, { user: delegatedUser, method: "POST" });
    const recruitingPage = await request(`/forum/${meetupThread.id}`);
    assert.match(recruitingPage.data, /招募中/);
    assert.match(recruitingPage.data, /登录后参加/);
    const playMate = await storage.devCreateEmailUser("playmate@example.com", "Testpass123!", "球友");
    await request(signupUrl, { user: playMate, method: "POST" });
    assert.match((await request(`/forum/${meetupThread.id}`)).data, /已满员/);
    await request(`/api/forum/threads/${meetupThread.id}`, { user: adminUser, method: "DELETE" });

    // ---- 论坛图片 ----
    async function upload(user, name, buffer, type = "image/png") {
      const form = new FormData();
      form.append("file", new File([buffer], name, { type }));
      const response = await fetch(`${base}/api/forum/attachments`, {
        method: "POST",
        headers: user ? { Cookie: `bd_dev_uid=${user.id}` } : {},
        body: form,
        signal: AbortSignal.timeout(10_000),
      });
      const text = await response.text();
      return { status: response.status, data: text ? JSON.parse(text) : {} };
    }
    async function removeStaged(user, id) {
      const response = await fetch(`${base}/api/forum/attachments?id=${encodeURIComponent(id)}`, {
        method: "DELETE",
        headers: user ? { Cookie: `bd_dev_uid=${user.id}` } : {},
        signal: AbortSignal.timeout(10_000),
      });
      await response.text();
      return { status: response.status };
    }
    const png = await sharp({
      create: { width: 16, height: 16, channels: 3, background: { r: 10, g: 120, b: 200 } },
    })
      .png()
      .toBuffer();

    assert.equal((await upload(null, "a.png", png)).status, 401);
    checks += 1;
    assert.equal((await upload(userA, "a.txt", Buffer.from("hello"), "text/plain")).status, 400);
    checks += 1;
    const stagedOnly = await upload(userA, "s.png", png);
    assert.equal(stagedOnly.status, 201, JSON.stringify(stagedOnly.data));
    checks += 1;
    assert.equal((await removeStaged(userA, stagedOnly.data.attachment.id)).status, 200);
    checks += 1;
    assert.equal((await removeStaged(userA, stagedOnly.data.attachment.id)).status, 404);
    checks += 1;

    const uploaded = await upload(userA, "a.png", png);
    assert.equal(uploaded.status, 201, JSON.stringify(uploaded.data));
    checks += 1;
    assert.match(uploaded.data.attachment.url, /^\/api\/forum\/media\//);
    const thumb = await fetch(`${base}${uploaded.data.attachment.thumbUrl}`, {
      signal: AbortSignal.timeout(10_000),
    });
    assert.equal(thumb.status, 200);
    assert.match(thumb.headers.get("content-type") ?? "", /image\/webp/);
    await thumb.arrayBuffer();
    checks += 1;

    const imageThread = (
      await request("/api/forum/threads", {
        user: userA,
        method: "POST",
        status: 201,
        body: { title: "图片帖", content: "", attachmentIds: [uploaded.data.attachment.id] },
      })
    ).data.thread;
    assert.equal(imageThread.attachments.length, 1);
    const imagePage = await request(`/forum/${imageThread.id}`);
    assert.match(imagePage.data, /\/api\/forum\/media\//);
    assert.equal((await removeStaged(userA, uploaded.data.attachment.id)).status, 404, "已发布的图片不能再按暂存删除");
    checks += 1;

    const commentUpload = await upload(userB, "c.png", png);
    assert.equal(commentUpload.status, 201, JSON.stringify(commentUpload.data));
    checks += 1;
    const imageComment = (
      await request(`/api/forum/threads/${imageThread.id}/comments`, {
        user: userB,
        method: "POST",
        status: 201,
        body: { content: "", attachmentIds: [commentUpload.data.attachment.id] },
      })
    ).data.comment;
    assert.equal(imageComment.attachments.length, 1);
    const listedComments = (await request(`/api/forum/threads/${imageThread.id}/comments`)).data.comments;
    assert.equal(listedComments[0].attachments[0].id, commentUpload.data.attachment.id);

    // ---- 评论编辑 ----
    const editedComment = (
      await request(`/api/forum/threads/${imageThread.id}/comments`, {
        user: userB,
        method: "PATCH",
        status: 200,
        body: {
          commentId: imageComment.id,
          content: "改过的评论",
          keepAttachmentIds: [commentUpload.data.attachment.id],
        },
      })
    ).data.comment;
    assert.equal(editedComment.content, "改过的评论");
    assert.equal(editedComment.attachments.length, 1);
    const editedPage = await request(`/forum/${imageThread.id}`);
    assert.match(editedPage.data, /改过的评论/);
    await request(`/api/forum/threads/${imageThread.id}/comments`, {
      user: userA,
      method: "PATCH",
      body: { commentId: imageComment.id, content: "越权" },
      status: 403,
    });
    await request(`/api/forum/threads/${imageThread.id}/comments`, {
      user: userB,
      method: "PATCH",
      body: { content: "缺少 commentId" },
      status: 400,
    });
    await request(`/api/forum/threads/${imageThread.id}/comments`, {
      user: userB,
      method: "PATCH",
      body: { commentId: "missing", content: "不存在" },
      status: 404,
    });

    // ---- 帖子编辑与「我的帖子」 ----
    const editedThread = (
      await request(`/api/forum/threads/${imageThread.id}`, {
        user: userA,
        method: "PATCH",
        status: 200,
        body: {
          title: "图片帖（已编辑）",
          content: "补一句说明",
          keepAttachmentIds: [uploaded.data.attachment.id],
        },
      })
    ).data.thread;
    assert.equal(editedThread.title, "图片帖（已编辑）");
    assert.equal(editedThread.content, "补一句说明");
    assert.equal(editedThread.attachments.length, 1);
    const editedThreadPage = await request(`/forum/${imageThread.id}`);
    assert.match(editedThreadPage.data, /图片帖（已编辑）/);
    await request(`/api/forum/threads/${imageThread.id}`, {
      user: userB,
      method: "PATCH",
      body: { title: "越权", content: "越权" },
      status: 403,
    });
    await request(`/api/forum/threads/${imageThread.id}`, {
      user: userA,
      method: "PATCH",
      body: { title: "   " },
      status: 400,
    });
    const myPostsPage = await request("/me/posts", { user: userA });
    assert.match(myPostsPage.data, /图片帖（已编辑）/);
    const otherPostsPage = await request("/me/posts", { user: userB });
    assert.doesNotMatch(otherPostsPage.data, /图片帖（已编辑）/);

    await request(`/api/forum/threads/${imageThread.id}`, { user: userA, method: "DELETE" });
    const removed = await fetch(`${base}${uploaded.data.attachment.url}`, {
      signal: AbortSignal.timeout(10_000),
    });
    assert.equal(removed.status, 404, "删帖后图片文件同步清理");
    await removed.arrayBuffer();
    checks += 1;

    // ---- 超级管理员 ----
    const modThread = (
      await request("/api/forum/threads", {
        user: userA,
        method: "POST",
        status: 201,
        body: { title: "待审核帖子", content: "内容" },
      })
    ).data.thread;
    const modComment = (
      await request(`/api/forum/threads/${modThread.id}/comments`, {
        user: userB,
        method: "POST",
        status: 201,
        body: { content: "待审核评论" },
      })
    ).data.comment;
    // ---- 评论点赞 / 排序 / 举报与内容治理 ----
    const commentLikeUrl = `/api/forum/threads/${modThread.id}/comments/${modComment.id}/like`;
    const likedComment = (
      await request(commentLikeUrl, { user: userA, method: "POST" })
    ).data.comment;
    assert.equal(likedComment.likeCount, 1);
    assert.deepEqual(likedComment.likedBy, [userA.id]);
    assert.equal(
      (await request(commentLikeUrl, { user: userA, method: "POST" })).data.comment.likeCount,
      0,
      "再次点击应取消点赞",
    );
    await request(commentLikeUrl, { method: "POST", status: 401 });
    for (const sortValue of ["oldest", "newest", "hot"]) {
      await request(`/api/forum/threads/${modThread.id}/comments?sort=${sortValue}`);
    }
    await request(`/api/forum/threads/${modThread.id}/comments`, {
      user: userB, method: "POST", body: { content: "刷单兼职" }, status: 400,
    });
    const reportUrl = `/api/forum/threads/${modThread.id}/comments/${modComment.id}/report`;
    await request(reportUrl, { method: "POST", body: { reason: "spam" }, status: 401 });
    await request(reportUrl, { user: userA, method: "POST", body: { reason: "bad" }, status: 400 });
    await request(reportUrl, {
      user: userA, method: "POST", status: 201,
      body: { reason: "spam", detail: "疑似广告" },
    });
    await request("/api/admin/comment-reports", { user: userA, status: 403 });
    const reports = (
      await request("/api/admin/comment-reports", { user: adminUser })
    ).data.reports;
    const report = reports.find((item) => item.commentId === modComment.id);
    assert.ok(report, "管理员应能看到举报");
    assert.equal(report.status, "pending");
    await request(`/api/admin/comment-reports/${report.id}`, {
      user: userA, method: "PATCH", body: { status: "resolved" }, status: 403,
    });
    await request(`/api/admin/comment-reports/${report.id}`, {
      user: adminUser, method: "PATCH", body: { status: "resolved" },
    });
    await request(
      `/api/forum/threads/${modThread.id}/comments?commentId=${modComment.id}`,
      { user: userA, method: "DELETE", status: 403 },
    );
    await request(
      `/api/forum/threads/${modThread.id}/comments?commentId=${modComment.id}`,
      { user: adminUser, method: "DELETE" },
    );
    assert.equal(
      (await request(`/api/forum/threads/${modThread.id}/comments`)).data
        .comments.length,
      0,
    );
    await request(`/api/forum/threads/${modThread.id}`, {
      user: userB,
      method: "DELETE",
      status: 403,
    });
    await request(`/api/forum/threads/${modThread.id}`, {
      user: adminUser,
      method: "DELETE",
    });
    await request(`/api/forum/threads/${modThread.id}`, { status: 404 });

    const adminPage = await request("/admin", { user: adminUser });
    assert.match(adminPage.data, /管理后台/);
    assert.match(adminPage.data, /今晚约球/);
    await request("/admin", { user: userA, status: 404 });

    // ---- 后台授权管理员 ----
    await request("/api/admin/admins", {
      user: userA,
      method: "POST",
      body: { email: "delegate@example.com" },
      status: 403,
    });
    await request("/api/admin/admins", {
      user: adminUser,
      method: "POST",
      body: { email: "nobody@example.com" },
      status: 404,
    });
    await request("/api/admin/admins", {
      user: adminUser,
      method: "POST",
      body: { email: "delegate@example.com" },
    });
    await request("/api/admin/admins", {
      user: adminUser,
      method: "POST",
      body: { email: "delegate@example.com" },
      status: 409,
    });
    const adminsPage = await request("/admin/admins", { user: adminUser });
    assert.match(adminsPage.data, /delegate@example\.com/);
    assert.match(adminsPage.data, /后台授权/);
    await request("/admin/admins", { user: delegatedUser });

    const delegatedTarget = (
      await request("/api/forum/threads", {
        user: userA,
        method: "POST",
        status: 201,
        body: { title: "被授权人删除的帖子", content: "内容" },
      })
    ).data.thread;
    await request(`/api/forum/threads/${delegatedTarget.id}`, {
      user: delegatedUser,
      method: "DELETE",
    });
    await request(`/api/forum/threads/${delegatedTarget.id}`, { status: 404 });

    await request("/api/admin/admins?email=admin@example.com", {
      user: adminUser,
      method: "DELETE",
      status: 400,
    });
    await request("/api/admin/admins?email=delegate@example.com", {
      user: adminUser,
      method: "DELETE",
    });
    await request("/admin/admins", { user: delegatedUser, status: 404 });

    const adminThreadView = await request(`/forum/${thread.id}?from=admin`, {
      user: adminUser,
    });
    assert.match(adminThreadView.data, /返回管理后台/);
    const memberThreadView = await request(`/forum/${thread.id}?from=admin`, {
      user: userA,
    });
    assert.match(memberThreadView.data, /返回论坛/);
    assert.doesNotMatch(memberThreadView.data, /返回管理后台/);

    // ---- 服务端分页 ----
    const boardsModule = loadTs("lib/boards.ts");
    const pageOwner = await storage.devCreateGuestUser();
    for (let index = 1; index <= 13; index += 1) {
      await boardsModule.createBoard(pageOwner.id, { name: `分页球局 ${index}` }, pageOwner.name);
    }
    const boardPageOne = await request("/boards", { user: pageOwner });
    const boardPageTwo = await request("/boards?page=2", { user: pageOwner });
    assert.match(boardPageOne.data, /共 13 块/);
    assert.match(boardPageTwo.data, /aria-label="记分牌第 2 页" aria-current="page"/);
    assert.match(boardPageTwo.data, /下一页|上一页/);

    const forumModule = loadTs("lib/forum.ts");
    const pagedThread = await forumModule.createThread(
      userA.id, userA.name, { title: "分页帖子", content: "测试正文" },
      { ip: null, ipLocation: null },
    );
    for (let index = 1; index <= 21; index += 1) {
      await forumModule.createComment(
        pagedThread.id, userA.id, userA.name,
        { content: `分页评论第 ${index} 条` },
        { ip: null, ipLocation: null },
      );
    }
    const pagedCommentUrl = `/api/forum/threads/${pagedThread.id}/comments`;
    const commentPageOne = (await request(pagedCommentUrl)).data;
    const commentPageTwo = (await request(`${pagedCommentUrl}?page=2`)).data;
    assert.equal(commentPageOne.comments.length, 20);
    assert.equal(commentPageTwo.comments.length, 1);
    assert.equal(commentPageTwo.total, 21);
    assert.equal(commentPageTwo.totalPages, 2);
    const commentHtml = await request(`/forum/${pagedThread.id}?page=2`);
    assert.match(commentHtml.data, /aria-label="评论第 2 页" aria-current="page"/);
    assert.match(commentHtml.data, /分页评论第/);
    await request(pagedCommentUrl, {
      user: userA,
      method: "PATCH",
      body: { commentId: commentPageTwo.comments[0].id, content: "末页编辑成功" },
    });
    await request(`${pagedCommentUrl}?commentId=${commentPageTwo.comments[0].id}`, {
      user: userA,
      method: "DELETE",
    });
    assert.equal((await request(`${pagedCommentUrl}?page=999`)).data.page, 1);

    console.log(`冒烟测试通过：${checks} 次 HTTP 检查，使用独立临时数据库。`);
  } catch (error) {
    if (log) console.error(log);
    throw error;
  } finally {
    if (server && server.exitCode === null && server.signalCode === null) {
      const stopped = new Promise((resolve) => server.once("exit", resolve));
      server.kill();
      await stopped;
    }
    globalThis.__bdSqliteDb?.close();
    delete globalThis.__bdSqliteDb;
    fs.rmSync(temp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
}

// Exercise route handlers against an isolated SQL fixture. Never connect to the configured MySQL instance.
async function matchSmoke() {
  process.env.NODE_ENV = "production";
  process.env.MYSQL_HOST = "127.0.0.1";
  process.env.MYSQL_PORT = "1";
  const { DatabaseSync } = require("node:sqlite");
  const db = new DatabaseSync(":memory:");
  db.exec(`
    CREATE TABLE users(id, name, email, is_guest, is_admin);
    INSERT INTO users VALUES ('tester','球友',null,1,0);
    CREATE TABLE boards(id,owner_id,name,player_a,player_b,target_score,best_of,first_server,events,created_at,updated_at,archived_at);
    INSERT INTO boards VALUES ('demo','tester','周末友谊赛','林羽','陈晨',21,3,'A','[]','2026-01-01','2026-01-01',null);
    CREATE TABLE vision_sessions(id,board_id,owner_id,invite_token,status,created_at);
    CREATE TABLE vision_cameras(id,session_id,name,token,last_seen_at,created_at);
    CREATE TABLE vision_reviews(id,session_id,requested_at,status,decision,deciding_at);
    CREATE TABLE vision_clips(id,review_id,camera_id,part,storage_key,mime_type,size_bytes,recorded_at,created_at);
  `);
  const fixture = {
    async getConnection() { return this; },
    release() {},
    async query(sql, params = []) {
      const stmt = db.prepare(sql);
      return /^\s*SELECT/i.test(sql) ? [stmt.all(...params)] : [{affectedRows:stmt.run(...params).changes}];
    }
  };
  let user = {id:"tester"};
  const load = createLoader({
    "mysql2/promise": {createPool: () => fixture},
    "@/lib/auth": {getSessionUser: async () => user},
  });
  const board = "/api/boards/demo";
  const vision = board + "/vision";
  const headers = {};
  const call = async (url, opts = {}) => {
    const req = new Request("http://localhost" + url, opts);
    const pathname = new URL(req.url).pathname;
    const clipId = pathname.split("/clips/")[1];
    const file = "app" + pathname.replace("/demo", "/[id]").replace(/\/clips\/.+$/, "/clips/[clipId]") + "/route.ts";
    const handler = load(file)[req.method];
    return handler(req, {params:Promise.resolve({id:"demo",clipId})});
  };
  const request = async (url, method="GET", body, options={}) => {
    const res = await call(url, {method, headers:{"Content-Type":"application/json"},
      body:JSON.stringify(body), ...options});
    const data = await res.json();
    assert.ok(res.ok, url + " " + JSON.stringify(data));
    return data;
  };
  try {
    const {session} = await request(vision,"POST");
    const cameras = [];
    for (const name of ["左边线","右后场"]) {
      const {token} = await request(vision+"/camera","POST",{name,inviteToken:session.inviteToken});
      const camera = {Authorization:"Bearer "+token};
      cameras.push(camera);
      await request(vision+"/camera","GET",undefined,{headers:camera});
    }
    const {review} = await request(vision+"/review","POST");
    for (const camera of cameras) {
      const form = new FormData();
      form.set("reviewId",review.id);
      form.set("part","0");
      form.set("recordedAt",new Date().toISOString());
      form.set("video",new Blob([Buffer.alloc(512,9)],{type:"video/webm"}),"replay.webm");
      const {clip} = await request(vision+"/clips","POST",undefined,{headers:camera,body:form});
      const url = vision+"/clips/"+clip.id;
      user = null;
      assert.equal((await call(url)).status,401);
      user = {id:"tester"};
      const range = await call(url,{headers:{...headers,range:"bytes=20-39"}});
      assert.equal(range.status,206);
      assert.equal(range.headers.get("content-range"),"bytes 20-39/512");
      assert.equal((await range.arrayBuffer()).byteLength,20);
      assert.equal((await call(url,{headers:{...headers,range:"bytes=600-"}})).status,416);
    }
    const latest = await request(vision+"?view=latest");
    assert.equal(latest.reviews.length,0);
    assert.equal(latest.session.review.clips.length,2);
    for (let i=0; i<2; i++) {
      const result = await request(vision+"/review","PATCH",{reviewId:review.id,decision:"A"});
      assert.equal(result.board.events.length,1);
    }
    const undo = await request(board+"/events","POST",{type:"undo"});
    assert.equal(undo.board.events.length,0);
    console.log("PASS · route handlers, 2 cameras, upload, 401/206/416, review, duplicate confirmation, undo");
    await request(vision,"DELETE");
    assert.equal((await request(vision)).session,null);
  } finally {

    db.close();
    fs.rmSync(temp,{recursive:true,force:true});
  }
}

(legacy ? main() : matchSmoke()).catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
