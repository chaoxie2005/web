// Run independent tests on current checkouts. SQLite/Supabase integration cases require the retired fixture.
const assert = require("node:assert/strict");
const { test, after } = require("node:test");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { execFileSync } = require("node:child_process");
const { createLoader } = require("./load-ts.cjs");

const temp = fs.mkdtempSync(path.join(os.tmpdir(), "badminton-regression-"));
process.env.SQLITE_PATH = path.join(temp, "test.db");
process.env.DEV_DB_PATH = path.join(temp, "unused.json");
process.env.UPLOADS_PATH = path.join(temp, "uploads");
process.env.ADMIN_EMAILS = "boss@example.com, Sec@Example.com";
process.env.NEXT_PUBLIC_SUPABASE_URL = "";
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "";
const deliveries = new Map();
let deliver = async (email, code) => deliveries.set(email, code);
const loadTs = createLoader({
  "@/lib/mailer": { sendVerificationMail: (...args) => deliver(...args) },
});
const codes = loadTs("lib/email-codes.ts");
// Keep SQLite integration cases available for the legacy fixture. Pure tests also run on MySQL checkouts.
const storage = fs.existsSync(path.join(__dirname, "../lib/dev-store.ts"))
  ? loadTs("lib/dev-store.ts")
  : null;
const legacyTest = storage ? test : (name, fn) => test(name, { skip: "依赖旧 SQLite / Supabase 测试环境" }, fn);
const boards = loadTs("lib/boards.ts");
const vision = loadTs("lib/vision.ts");
const { classifyLine } = loadTs("lib/vision-geometry.ts");
const { findMovingShuttleCandidate } = loadTs("lib/vision-image.ts");
const { deriveState } = loadTs("lib/scoring.ts");
const { buildAnnouncement, pickChineseVoice } = loadTs("lib/voice.ts");
const { summarizeMatch } = loadTs("lib/match-summary.ts");
const { getMatchRhythm } = loadTs("lib/match-rhythm.ts");
const { serviceCourtForScore } = loadTs("lib/service-court.ts");
const { safeNext } = loadTs("lib/safe-next.ts");
const { readJson, fail } = loadTs("lib/http.ts");

after(() => {
  globalThis.__bdSqliteDb?.close();
  delete globalThis.__bdSqliteDb;
  fs.rmSync(temp, { recursive: true, force: true });
});

test("辅助判线在场内、场外与模糊边线上给出保守结果", () => {
  const a = { x: 0.5, y: 0.1 };
  const b = { x: 0.5, y: 0.9 };
  const inside = { x: 0.2, y: 0.5 };
  assert.equal(classifyLine(a, b, inside, { x: 0.3, y: 0.5 }), "in");
  assert.equal(classifyLine(a, b, inside, { x: 0.8, y: 0.5 }), "out");
  assert.equal(classifyLine(a, b, inside, { x: 0.5, y: 0.5 }), "uncertain");
  assert.equal(classifyLine(a, a, inside, { x: 0.8, y: 0.5 }), "uncertain");
});

test("帧差分只把边线附近的小块白色运动目标作为候选", () => {
  const width = 32, height = 32;
  const oldData = new Uint8ClampedArray(width * height * 4);
  const newData = new Uint8ClampedArray(width * height * 4);
  for (let y = 15; y < 17; y += 1) for (let x = 17; x < 19; x += 1) {
    const offset = (y * width + x) * 4;
    newData[offset] = 245; newData[offset + 1] = 245; newData[offset + 2] = 245;
  }
  const candidate = findMovingShuttleCandidate(
    { width, height, data: newData }, { width, height, data: oldData },
    { x: 0.5, y: 0 }, { x: 0.5, y: 1 },
  );
  assert.ok(candidate && candidate.x > 0.5 && candidate.x < 0.65);
  assert.equal(findMovingShuttleCandidate(
    { width, height, data: oldData }, { width, height, data: oldData },
    { x: 0.5, y: 0 }, { x: 0.5, y: 1 },
  ), null);
});

legacyTest("多机位会话限制四台，只有创建者判分，重复确认不会重复加分，结束后删除录像", async () => {
  const owner = await storage.devCreateGuestUser();
  const other = await storage.devCreateGuestUser();
  const board = await boards.createBoard(owner.id, { name: "机位测试", requireConfirm: false });
  await assert.rejects(vision.startVision(board.id, other.id), { code: "FORBIDDEN" });
  const session = await vision.startVision(board.id, owner.id);
  await assert.rejects(vision.joinVision(board.id, "bad", "假机位"), { code: "FORBIDDEN" });
  const cameras = [];
  for (let i = 0; i < 4; i += 1) cameras.push(await vision.joinVision(board.id, session.inviteToken, `机位${i + 1}`));
  await assert.rejects(vision.joinVision(board.id, session.inviteToken, "第五台"), { code: "BAD_REQUEST" });
  const review = await vision.requestVisionReview(board.id, owner.id);
  assert.equal((await vision.pollVisionCamera(board.id, cameras[0].token)).review.id, review.id);
  const clip = await vision.uploadVisionClip(board.id, cameras[0].token, {
    reviewId: review.id, part: 0, recordedAt: new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString(),
    mimeType: "video/webm", data: Buffer.alloc(512, 1),
  });
  assert.ok(clip.id, "手机时钟偏差不应阻止录像上传");
  await assert.rejects(vision.uploadVisionClip(board.id, cameras[0].token, {
    reviewId: review.id, part: 0, recordedAt: "not-a-date",
    mimeType: "video/webm", data: Buffer.alloc(512, 1),
  }), { code: "BAD_REQUEST" });
  await assert.rejects(vision.getVisionClip(board.id, other.id, clip.id), { code: "FORBIDDEN" });
  assert.equal((await vision.getVisionClip(board.id, owner.id, clip.id)).data.length, 512);
  await assert.rejects(vision.decideVisionReview(board.id, other.id, review.id, "A"), { code: "FORBIDDEN" });
  await vision.decideVisionReview(board.id, owner.id, review.id, "A");
  await vision.decideVisionReview(board.id, owner.id, review.id, "A");
  assert.equal((await vision.getVisionReviews(board.id, owner.id))[0].clips[0].id, clip.id, "确认后仍可在录像列表中找到片段");
  await assert.rejects(vision.getVisionReviews(board.id, other.id), { code: "FORBIDDEN" });
  assert.equal((await boards.getBoardSnapshot(board.id)).events.filter((event) => event.type === "point").length, 1);
  const concurrentReview = await vision.requestVisionReview(board.id, owner.id);
  const nextClip = await vision.uploadVisionClip(board.id, cameras[0].token, {
    reviewId: concurrentReview.id, part: 0, recordedAt: new Date().toISOString(),
    mimeType: "video/webm", data: Buffer.alloc(512, 2),
  });
  assert.equal((await vision.getVisionReviews(board.id, owner.id)).length, 2, "新复核不会覆盖上一球录像");
  assert.equal((await vision.getVisionReviews(board.id, owner.id))[0].clips[0].id, nextClip.id);
  assert.equal((await vision.getVisionReviews(board.id, owner.id))[1].clips[0].id, clip.id);
  assert.equal((await vision.getVisionClip(board.id, owner.id, clip.id)).data.length, 512, "创建者仍可回放上一球");
  const decisions = await Promise.allSettled([
    vision.decideVisionReview(board.id, owner.id, concurrentReview.id, "A"),
    vision.decideVisionReview(board.id, owner.id, concurrentReview.id, "B"),
  ]);
  assert.equal(decisions.filter((item) => item.status === "fulfilled").length, 1);
  assert.equal((await boards.getBoardSnapshot(board.id)).events.filter((event) => event.type === "point" && event.visionReviewId === concurrentReview.id).length, 1);
  await vision.closeVision(board.id, owner.id);
  assert.equal(await vision.getVisionState(board.id, owner.id), null);
  assert.deepEqual(await vision.getVisionReviews(board.id, owner.id), []);
  await assert.rejects(vision.pollVisionCamera(board.id, cameras[0].token), { code: "NOT_FOUND" });
  await assert.rejects(vision.getVisionClip(board.id, owner.id, clip.id), { code: "NOT_FOUND" });
  const nextSession = await vision.startVision(board.id, owner.id);
  const nextCamera = await vision.joinVision(board.id, nextSession.inviteToken, "清理测试");
  const nextReview = await vision.requestVisionReview(board.id, owner.id);
  await vision.uploadVisionClip(board.id, nextCamera.token, {
    reviewId: nextReview.id, part: 0, recordedAt: new Date().toISOString(),
    mimeType: "video/webm", data: Buffer.alloc(512, 1),
  });
  assert.ok(fs.readdirSync(path.join(temp, "uploads", "vision")).length > 0);
  await storage.devDeleteGuestUser(owner.id);
  assert.equal(fs.readdirSync(path.join(temp, "uploads", "vision")).length, 0, "游客删除同步清理摄像录像");
});

test("站内跳转拒绝外部地址、反斜杠、控制字符和归一化绕过", () => {
  for (const input of [null, [], "https://evil.example", "//evil.example", "/\\evil.example", "/\t/evil.example", "/a/..//evil.example", "/%2e%2e//evil.example"]) {
    assert.equal(safeNext(input), "/boards", String(input));
  }
  assert.equal(safeNext("/boards/new?source=login#form"), "/boards/new?source=login#form");
});

test("非法 JSON 与非对象请求都返回 400，合法对象正常读取", async () => {
  for (const body of ["not-json", "", "null", "[]", "42", '"text"']) {
    await assert.rejects(readJson(new Request("http://localhost/api", { method: "POST", body })), (error) => fail(error).status === 400);
  }
  assert.deepEqual(await readJson(new Request("http://localhost/api", { method: "POST", body: '{"name":"测试"}' })), { name: "测试" });
});

legacyTest("验证码按邮箱和用途隔离，验证成功只能使用一次", async () => {
  const email = "once@example.com";
  await codes.sendCode(email, "register");
  const code = deliveries.get(email);
  assert.notEqual(storage.devReadEmailCode(`register:${email}`).hash, code);
  assert.equal(codes.verifyCode(email, "reset", code), false);
  assert.equal(codes.verifyCode(" ONCE@EXAMPLE.COM ", "register", code), true);
  assert.equal(codes.verifyCode(email, "register", code), false);
  await assert.rejects(codes.sendCode(email, "register"), { status: 429 });
});

legacyTest("验证码能由新进程读取，错误次数限制也能跨进程保留", async () => {
  const email = "restart@example.com";
  await codes.sendCode(email, "reset");
  for (let index = 0; index < 4; index += 1) assert.equal(codes.verifyCode(email, "reset", "000000"), false);
  const result = execFileSync(process.execPath, ["-e", `
    const {createLoader}=require('./scripts/load-ts.cjs');
    const codes=createLoader()('lib/email-codes.ts');
    console.log(JSON.stringify([codes.verifyCode('${email}','reset','${deliveries.get(email)}'), codes.verifyCode('${email}','reset','${deliveries.get(email)}')]));
  `], { cwd: path.resolve(__dirname, ".."), encoding: "utf8", windowsHide: true });
  assert.deepEqual(JSON.parse(result), [true, false]);
  assert.equal(codes.verifyCode(email, "reset", deliveries.get(email)), false);
});

legacyTest("错误五次后验证码失效，不能通过失败校验绕过发送冷却", async () => {
  const email = "attempts@example.com";
  await codes.sendCode(email, "register");
  for (let index = 0; index < 5; index += 1) assert.equal(codes.verifyCode(email, "register", "000000"), false);
  assert.equal(codes.verifyCode(email, "register", deliveries.get(email)), false);
  await assert.rejects(codes.sendCode(email, "register"), { status: 429 });
});

legacyTest("过期或使用验证码不会重置每小时发送上限", async (t) => {
  let now = Date.now();
  t.mock.method(Date, "now", () => now);
  const email = "hourly@example.com";
  for (let index = 0; index < 5; index += 1) {
    await codes.sendCode(email, "reset");
    if (index % 2 === 0) assert.equal(codes.verifyCode(email, "reset", deliveries.get(email)), true);
    now += 11 * 60_000;
    assert.equal(codes.verifyCode(email, "reset", deliveries.get(email)), false);
  }
  await assert.rejects(codes.sendCode(email, "reset"), { status: 429 });
  now += 6 * 60_000;
  await codes.sendCode(email, "reset");
});

legacyTest("并发发送只投递一封，发送失败后可重试", async () => {
  let release;
  deliver = () => new Promise((resolve) => { release = resolve; });
  const first = codes.sendCode("parallel@example.com", "register");
  await assert.rejects(codes.sendCode("parallel@example.com", "register"), { status: 429 });
  release();
  await first;
  deliver = async () => { throw new Error("测试邮件故障"); };
  await assert.rejects(codes.sendCode("retry@example.com", "register"), { status: 502 });
  deliver = async (email, code) => deliveries.set(email, code);
  await codes.sendCode("retry@example.com", "register");
  assert.equal(codes.verifyCode("retry@example.com", "register", deliveries.get("retry@example.com")), true);
});

legacyTest("已开始的比赛锁定规则，改名、确认和撤回仍正常", async () => {
  const user = await storage.devCreateGuestUser();
  const board = await boards.createBoard(user.id, { targetScore: 21, bestOf: 3, requireConfirm: false });
  await boards.updateBoardMeta(board.id, user.id, { requireConfirm: true });
  await boards.updateBoardMeta(board.id, user.id, { requireConfirm: false });
  for (let index = 0; index < 21; index += 1) await boards.appendEvent(board.id, user.id, { type: "point", player: "A", at: new Date().toISOString() });
  const before = await boards.getBoardRecord(board.id);
  assert.equal(deriveState(before).gamesA, 1);
  await assert.rejects(boards.updateBoardMeta(board.id, user.id, { requireConfirm: true }), { code: "BAD_REQUEST" });
  await assert.rejects(storage.devUpdateBoardMeta(board.id, user.id, { requireConfirm: true }), { code: "BAD_REQUEST" });
  const renamed = await boards.updateBoardMeta(board.id, user.id, { name: "改名" });
  assert.equal(deriveState(renamed).gamesA, 1);
  assert.deepEqual(renamed.events, before.events);
  assert.equal(deriveState(await boards.undoLastEvent(board.id, user.id)).scoreA, 20);

  const pending = await boards.createBoard(user.id, { targetScore: 1, bestOf: 1, requireConfirm: true });
  for (let index = 0; index < 2; index += 1) await boards.appendEvent(pending.id, user.id, { type: "point", player: "A", at: new Date().toISOString() });
  await assert.rejects(boards.updateBoardMeta(pending.id, user.id, { requireConfirm: false }), { code: "BAD_REQUEST" });
  const confirmed = await boards.appendEvent(pending.id, user.id, { type: "confirm", at: new Date().toISOString() });
  assert.equal(deriveState(confirmed).status, "finished");
  assert.ok(deriveState(await boards.undoLastEvent(pending.id, user.id)).pendingGame);
});

legacyTest("Supabase 重置密码能查到第二页用户，未找到时正常结束", async () => {
  const pages = [];
  const updates = [];
  const loadAuth = createLoader({
    "@/lib/env": { supabaseConfigured: () => true },
    "@/lib/email-codes": { verifyCode: () => true },
    "@/lib/supabase/admin": { supabaseAdmin: () => ({ auth: { admin: {
      listUsers: async ({ page }) => {
        pages.push(page);
        return { data: { users: page === 1 ? Array.from({ length: 1000 }, (_, index) => ({ id: String(index), email: `user${index}@example.com` })) : [{ id: "target", email: "TARGET@example.com" }] }, error: null };
      },
      updateUserById: async (...args) => { updates.push(args); return { error: null }; },
    } } }) },
    "@/lib/supabase/server": { getSupabaseServer: async () => ({ auth: { signOut: async () => {} } }) },
    "next/navigation": { redirect: (url) => { throw new Error(`redirect:${url}`); } },
  });
  const { resetPasswordAction } = loadAuth("app/actions/auth.ts");
  const data = new FormData();
  for (const [key, value] of Object.entries({ email: "target@example.com", code: "123456", password: "new-password", confirm: "new-password" })) data.set(key, value);
  await assert.rejects(resetPasswordAction({}, data), { message: "redirect:/login?reset=1" });
  assert.deepEqual(pages, [1, 2]);
  assert.deepEqual(updates, [["target", { password: "new-password" }]]);
  pages.length = 0;
  data.set("email", "missing@example.com");
  assert.deepEqual(await resetPasswordAction({}, data), { error: "该邮箱还没有注册" });
  assert.deepEqual(pages, [1, 2]);
});

function logoutHarness({ user = null, cloud = false, admin, deleteGuest = storage.devDeleteGuestUser, signOutError = null, sessionError = null } = {}) {
  const calls = [];
  const loadAuth = createLoader({
    "@/lib/auth": { DEV_COOKIE: "bd_dev_uid", getSessionUser: async () => user },
    "@/lib/env": { supabaseConfigured: () => cloud },
    "@/lib/dev-store": { ...storage, devDeleteGuestUser: async (id) => { calls.push(["deleteGuest", id]); await deleteGuest(id); } },
    "@/lib/email-codes": { verifyCode: () => false },
    "@/lib/supabase/admin": { supabaseAdmin: () => {
      calls.push(["admin"]);
      if (!admin) throw new Error("未配置 SUPABASE_SERVICE_ROLE_KEY");
      const fallback = emptyAdminClient();
      return {
        from: typeof admin.from === "function" ? admin.from : fallback.from,
        storage: admin.storage ?? fallback.storage,
        auth: { admin },
      };
    } },
    "@/lib/supabase/server": { getSupabaseServer: async () => ({ auth: {
      getUser: async () => ({ data: { user: user ? { id: user.id, email: user.email, is_anonymous: user.isGuest } : null }, error: sessionError }),
      signOut: async () => { calls.push(["signOut"]); return { error: signOutError }; },
    } }) },
    "next/headers": { cookies: async () => ({ delete: (name) => calls.push(["deleteCookie", name]) }) },
    "next/cache": { revalidatePath: (...args) => calls.push(["revalidate", ...args]) },
    "next/navigation": { redirect: (url) => { throw new Error(`redirect:${url}`); } },
  });
  const { logoutAction } = loadAuth("app/actions/auth.ts");
  return { calls, logout: (data) => logoutAction({}, data) };
}

function logoutData(user, confirmed = true) {
  const data = new FormData();
  if (user) data.set("expectedUserId", user.id);
  if (confirmed) data.set("confirmGuestDeletion", "yes");
  return data;
}

function emptyAdminClient(overrides = {}) {
  const builder = {
    select: () => builder,
    eq: () => builder,
    in: () => builder,
    then: (resolve) => resolve({ data: [], error: null }),
  };
  return {
    from: () => builder,
    storage: { from: () => ({ remove: async () => ({ error: null }) }) },
    ...overrides,
  };
}

legacyTest("游客退出硬删除账号、比赛事件和归档记录，不影响其他游客或正式账号", async () => {
  const guest = await storage.devCreateGuestUser();
  const other = await storage.devCreateGuestUser();
  const member = await storage.devCreateEmailUser("guest-cleanup-member@example.com", "member-password", "正式球友");
  const active = await boards.createBoard(guest.id, {});
  const archived = await boards.createBoard(guest.id, {});
  await boards.appendEvent(active.id, guest.id, { type: "point", player: "A", at: new Date().toISOString() });
  await boards.archiveBoard(archived.id, guest.id);
  const otherBoard = await boards.createBoard(other.id, {});
  const memberBoard = await boards.createBoard(member.id, {});
  const { logout, calls } = logoutHarness({ user: guest });
  const data = logoutData(guest);
  data.set("userId", other.id); // 伪造删除目标无效，始终使用服务端当前身份。
  await assert.rejects(logout(data), { message: "redirect:/" });
  assert.equal(await storage.devGetUser(guest.id), null);
  assert.equal(await boards.getBoardRecord(active.id), null);
  assert.equal(await boards.getBoardRecord(archived.id), null);
  assert.ok(await storage.devGetUser(other.id));
  assert.ok(await boards.getBoardRecord(otherBoard.id));
  assert.ok(await storage.devGetUser(member.id));
  assert.ok(await boards.getBoardRecord(memberBoard.id));
  assert.deepEqual(calls.slice(0, 2), [["deleteGuest", guest.id], ["deleteCookie", "bd_dev_uid"]]);
  await assert.rejects(boards.createBoard(guest.id, {}), { code: "UNAUTHORIZED" });
  await storage.devDeleteGuestUser(guest.id); // 重复清理可安全重试。
  const next = await storage.devCreateGuestUser();
  assert.notEqual(next.id, guest.id);
  assert.deepEqual(await boards.listAllBoards(next.id), []);
});

legacyTest("游客未确认、旧页面身份不符时均不清理、不退出", async () => {
  const guest = await storage.devCreateGuestUser();
  const board = await boards.createBoard(guest.id, {});
  const { logout, calls } = logoutHarness({ user: guest });
  assert.match((await logout(logoutData(guest, false))).error, /确认/);
  const stale = logoutData({ id: "old-guest" });
  assert.match((await logout(stale)).error, /身份已变化/);
  assert.deepEqual(calls, []);
  assert.ok(await storage.devGetUser(guest.id));
  assert.ok(await boards.getBoardRecord(board.id));
});

legacyTest("清理中途失败时事务回滚，账号和记分牌保留且不清除登录", async () => {
  const guest = await storage.devCreateGuestUser();
  const board = await boards.createBoard(guest.id, {});
  const before = await boards.getBoardRecord(board.id);
  const db = globalThis.__bdSqliteDb;
  db.exec(`CREATE TEMP TRIGGER fail_guest_cleanup BEFORE DELETE ON users
    WHEN OLD.id = '${guest.id}' BEGIN SELECT RAISE(ABORT, '强制删除失败'); END;`);
  try {
    const { logout, calls } = logoutHarness({ user: guest });
    assert.match((await logout(logoutData(guest))).error, /强制删除失败/);
    assert.deepEqual(calls, [["deleteGuest", guest.id]]);
    assert.ok(await storage.devGetUser(guest.id));
    assert.deepEqual(await boards.getBoardRecord(board.id), before);
  } finally {
    db.exec("DROP TRIGGER fail_guest_cleanup");
  }
});

legacyTest("正式账号退出仅清会话，底层游客清理函数也拒绝删除正式账号", async () => {
  const member = await storage.devCreateEmailUser("member-logout@example.com", "member-password", "正式球友");
  const board = await boards.createBoard(member.id, {});
  await assert.rejects(storage.devDeleteGuestUser(member.id), { code: "FORBIDDEN" });
  const { logout, calls } = logoutHarness({ user: member });
  await assert.rejects(logout(logoutData(member, false)), { message: "redirect:/" });
  assert.ok(!calls.some(([type]) => type === "deleteGuest"));
  assert.ok(await storage.devGetUser(member.id));
  assert.ok(await boards.getBoardRecord(board.id));
});

legacyTest("没有登录身份时只清无效会话，不能通过表单指定游客进行删除", async () => {
  const guest = await storage.devCreateGuestUser();
  const { logout, calls } = logoutHarness();
  await assert.rejects(logout(logoutData(guest)), { message: "redirect:/" });
  assert.ok(!calls.some(([type]) => type === "deleteGuest"));
  assert.ok(await storage.devGetUser(guest.id));
});

legacyTest("Supabase 游客只硬删除当前匿名账号，成功后才退出", async () => {
  const user = { id: "cloud-guest", isGuest: true, email: null };
  const sequence = [];
  const admin = emptyAdminClient({
    getUserById: async (id) => { sequence.push(["lookup", id]); return { data: { user: { id, is_anonymous: true } }, error: null }; },
    deleteUser: async (...args) => { sequence.push(["delete", ...args]); return { error: null }; },
  });
  const { logout, calls } = logoutHarness({ user, cloud: true, admin });
  await assert.rejects(logout(logoutData(user)), { message: "redirect:/" });
  assert.deepEqual(sequence, [["lookup", user.id], ["delete", user.id, false]]);
  // 第二次 admin 用于读取图片记录，随后才真正删除账号。
  assert.deepEqual(calls, [["admin"], ["admin"], ["signOut"], ["revalidate", "/", "layout"]]);
});

legacyTest("Supabase 删除失败或缺管理员配置时不退出，允许重试", async () => {
  const user = { id: "cloud-guest-failure", isGuest: true, email: null };
  const failingAdmin = emptyAdminClient({
    getUserById: async () => ({ data: { user: { is_anonymous: true } }, error: null }),
    deleteUser: async () => ({ error: { message: "测试云端删除失败" } }),
  });
  for (const admin of [undefined, failingAdmin]) {
    const { logout, calls } = logoutHarness({ user, cloud: true, admin });
    assert.match((await logout(logoutData(user))).error, /SERVICE_ROLE_KEY|测试云端删除失败/);
    assert.deepEqual(calls, admin ? [["admin"], ["admin"]] : [["admin"]]);
  }
});

legacyTest("Supabase 正式账号退出不调用管理员删除；游客已转正式账号时停止清理", async () => {
  const member = { id: "cloud-member", isGuest: false, email: "member@example.com" };
  const formal = logoutHarness({ user: member, cloud: true });
  await assert.rejects(formal.logout(logoutData(member, false)), { message: "redirect:/" });
  assert.deepEqual(formal.calls, [["signOut"], ["revalidate", "/", "layout"]]);
  const oldGuest = { ...member, isGuest: true, email: null };
  const converted = logoutHarness({ user: oldGuest, cloud: true, admin: {
    getUserById: async () => ({ data: { user: { is_anonymous: false, email: member.email } }, error: null }),
    deleteUser: async () => { assert.fail("不能删除已转换的正式账号"); },
  } });
  assert.match((await converted.logout(logoutData(oldGuest))).error, /已不是游客/);
  assert.deepEqual(converted.calls, [["admin"]]);
});

legacyTest("云端数据已删除但退出同步失败时明确提示，不误报数据仍被保留", async () => {
  const user = { id: "cloud-deleted-guest", isGuest: true, email: null };
  const { logout } = logoutHarness({ user, cloud: true, signOutError: { message: "退出网络故障" }, admin: {
    getUserById: async () => ({ data: { user: { is_anonymous: true } }, error: null }),
    deleteUser: async () => ({ error: null }),
  } });
  assert.match((await logout(logoutData(user))).error, /数据已清空/);
});

legacyTest("云端无法验证登录状态时不能误当成未登录而清除游客会话", async () => {
  const user = { id: "cloud-network-failure", isGuest: true, email: null };
  const { logout, calls } = logoutHarness({ user, cloud: true, sessionError: { name: "AuthRetryableFetchError" } });
  assert.match((await logout(logoutData(user))).error, /无法确认登录状态/);
  assert.deepEqual(calls, []);
});

function logoutUiHarness({ isGuest, menu }) {
  let confirming = false;
  let pending = false;
  let state = {};
  let refCursor = 0;
  const refs = [];
  let effectDeps;
  let effects;
  const calls = [];
  const modal = { open: false, showModal() { this.open = true; }, close() { this.open = false; } };
  const { LogoutForm } = createLoader({
    react: {
      useState: () => [confirming, (value) => { confirming = value; }],
      useRef: (value) => {
        const index = refCursor++;
        return refs[index] ?? (refs[index] = { current: value });
      },
      useId: () => "logout-ui",
      useEffect: (fn, deps) => {
        if (!effectDeps || deps.some((dep, index) => dep !== effectDeps[index])) effects.push(fn);
        effectDeps = deps;
      },
      useActionState: () => [state, () => calls.push("submit"), pending],
    },
    "@/app/actions/auth": { logoutAction: async () => ({}) },
  })("components/logout-form.tsx");
  return {
    calls, modal,
    render(next = {}) {
      if ("pending" in next) pending = next.pending;
      if ("error" in next) state = { error: next.error };
      refCursor = 0;
      effects = [];
      const tree = LogoutForm({ userId: "logout-ui-user", isGuest, menu, onConfirmationChange: (open) => calls.push(["modal", open]) });
      const nodes = screenNodes(tree);
      const buttons = nodes.filter((node) => node.type === "button");
      nodes.find((node) => node.type === "dialog").props.ref.current = modal;
      buttons[0].props.ref.current = { focus: () => calls.push("focus-trigger") };
      buttons[1].props.ref.current = { focus: () => calls.push("focus-cancel") };
      for (const effect of effects) effect();
      return {
        nodes, buttons,
        dialog: nodes.find((node) => node.type === "dialog"),
        form: nodes.find((node) => node.type === "form"),
        inputs: nodes.filter((node) => node.type === "input"),
      };
    },
  };
}

function cancelableEvent(extra = {}) {
  return { prevented: false, preventDefault() { this.prevented = true; }, ...extra };
}

test("两个退出入口、两类账号都先弹窗；取消及 Escape 不提交并恢复焦点", () => {
  for (const menu of [false, true]) for (const isGuest of [false, true]) {
    const h = logoutUiHarness({ isGuest, menu });
    let view = h.render();
    assert.equal(view.buttons[0].props.type, "button");
    assert.equal(view.buttons[0].props.role, menu ? "menuitem" : undefined);
    assert.equal(view.dialog.props.role, "alertdialog");
    assert.ok(view.nodes.some((node) => node.props?.id === view.dialog.props["aria-labelledby"]));
    assert.ok(!view.inputs.some((node) => node.props.name === "confirmGuestDeletion"));
    assert.ok(view.buttons[2].props.disabled);
    const premature = cancelableEvent();
    view.form.props.onSubmit(premature);
    assert.ok(premature.prevented);

    view.buttons[0].props.onClick();
    assert.ok(h.modal.open);
    assert.ok(h.calls.includes("focus-cancel"));
    view = h.render();
    assert.equal(view.buttons[2].props.type, "submit");
    assert.equal(view.buttons[2].props.disabled, false);
    assert.equal(view.inputs.some((node) => node.props.name === "confirmGuestDeletion" && node.props.value === "yes"), isGuest);
    assert.equal(view.inputs.find((node) => node.props.name === "expectedUserId").props.value, "logout-ui-user");
    const text = view.nodes.map((node) => node.props?.children).filter((child) => typeof child === "string").join("");
    assert.match(text, isGuest ? /永久删除.*无法恢复/ : /不会删除账号和比赛记录/);
    view.buttons[1].props.onClick();
    assert.equal(h.modal.open, false);
    assert.ok(h.calls.includes("focus-trigger"));
    assert.ok(!h.render().inputs.some((node) => node.props.name === "confirmGuestDeletion"));

    h.render().buttons[0].props.onClick();
    view = h.render();
    const escape = cancelableEvent();
    view.dialog.props.onCancel(escape);
    assert.ok(escape.prevented);
    assert.equal(h.modal.open, false);
    assert.ok(!h.calls.includes("submit"));
    assert.deepEqual(h.calls.filter(Array.isArray), [["modal", true], ["modal", false], ["modal", true], ["modal", false]]);
  }
});

test("退出确认防重复提交；处理中禁止取消、遮罩及 Escape 关闭，失败后可重试", () => {
  for (const isGuest of [false, true]) {
    const h = logoutUiHarness({ isGuest, menu: true });
    h.render().buttons[0].props.onClick();
    let view = h.render();
    const first = cancelableEvent();
    view.form.props.onSubmit(first);
    assert.equal(first.prevented, false);
    const duplicate = cancelableEvent();
    view.form.props.onSubmit(duplicate);
    assert.ok(duplicate.prevented);
    view.buttons[1].props.onClick();
    assert.ok(h.modal.open, "pending 首次渲染前也不能关闭");
    view = h.render({ pending: true });
    assert.ok(view.buttons.every((button) => button.props.disabled));
    assert.equal(view.form.props["aria-busy"], true);
    const escape = cancelableEvent();
    view.dialog.props.onCancel(escape);
    view.dialog.props.onClick({ target: h.modal, currentTarget: h.modal });
    assert.ok(escape.prevented);
    assert.ok(h.modal.open);
    view = h.render({ pending: false, error: "退出失败，请重试" });
    assert.equal(view.buttons[2].props.disabled, false);
    assert.ok(view.nodes.some((node) => node.props?.role === "alert" && node.props.children === "退出失败，请重试"));
    const retry = cancelableEvent();
    view.form.props.onSubmit(retry);
    assert.equal(retry.prevented, false);
  }
});

test("右上角退出弹窗打开时暂停菜单全局关闭监听，关闭后恢复", () => {
  const values = [];
  let cursor = 0;
  let effect;
  const listeners = new Map();
  const previous = globalThis.document;
  const LogoutForm = () => null;
  const { UserMenu } = createLoader({
    react: {
      useState: (initial) => {
        const index = cursor++;
        if (!(index in values)) values[index] = initial;
        return [values[index], (next) => { values[index] = typeof next === "function" ? next(values[index]) : next; }];
      },
      useRef: () => ({ current: { contains: () => false } }),
      useEffect: (fn) => { effect = fn; },
    },
    "next/link": () => null,
    "@/components/logout-form": { LogoutForm },
  })("components/user-menu.tsx");
  let cleanup;
  function render() {
    cursor = 0;
    const tree = UserMenu({ user: { id: "menu-user", name: "测试", isGuest: false } });
    cleanup?.();
    cleanup = effect();
    return screenNodes(tree);
  }
  try {
    globalThis.document = {
      addEventListener: (type, fn) => listeners.set(type, fn),
      removeEventListener: (type) => listeners.delete(type),
    };
    render().find((node) => node.type === "button").props.onClick();
    let nodes = render();
    assert.equal(listeners.size, 2);
    nodes.find((node) => node.type === LogoutForm).props.onConfirmationChange(true);
    nodes = render();
    assert.equal(listeners.size, 0);
    assert.ok(nodes.some((node) => node.type === LogoutForm));
    nodes.find((node) => node.type === LogoutForm).props.onConfirmationChange(false);
    render();
    assert.equal(listeners.size, 2);
    listeners.get("keydown")({ key: "Escape" });
    assert.ok(!render().some((node) => node.type === LogoutForm));
  } finally {
    cleanup?.();
    if (previous === undefined) delete globalThis.document;
    else globalThis.document = previous;
  }
});

test("赛前约定可选填、修剪空白，按 Unicode 字符校验 100 字上限", () => {
  const { normalizeNewBoard, normalizePatch, normalizeAgreementText } = loadTs("lib/scoring.ts");
  const empty = normalizeNewBoard({});
  assert.equal(empty.winnerReward, "");
  assert.equal(empty.loserPenalty, "");
  assert.equal(normalizeNewBoard({ winnerReward: "  下次选场地\n " }).winnerReward, "下次选场地");
  assert.equal(normalizePatch({ loserPenalty: "  负责收球  " }).loserPenalty, "负责收球");
  for (const text of ["球".repeat(100), "🏸".repeat(100)]) assert.equal(normalizeAgreementText(text, "约定"), text);
  for (const value of ["球".repeat(101), "🏸".repeat(101), {}, [], 42, false]) {
    assert.throws(() => normalizeAgreementText(value, "约定"), { code: "BAD_REQUEST" });
  }
});

legacyTest("约定持久保存，赛前能单独修改或清空，计分后禁止修改但可改名", async () => {
  const user = await storage.devCreateGuestUser();
  const other = await storage.devCreateGuestUser();
  const board = await boards.createBoard(user.id, { winnerReward: "优先选场地", loserPenalty: "赛后收球" });
  assert.equal((await boards.getBoardRecord(board.id)).winnerReward, "优先选场地");
  const patched = await boards.updateBoardMeta(board.id, user.id, { winnerReward: "", loserPenalty: "  整理球网  " });
  assert.equal(patched.winnerReward, "");
  assert.equal(patched.loserPenalty, "整理球网");
  await assert.rejects(boards.updateBoardMeta(board.id, other.id, { loserPenalty: "改约定" }), { code: "FORBIDDEN" });
  const child = execFileSync(process.execPath, ["-e", `
    const s=require('./scripts/load-ts.cjs').createLoader()('lib/dev-store.ts');
    s.devGetBoard('${board.id}').then(b=>console.log(JSON.stringify([b.winnerReward,b.loserPenalty])));
  `], { cwd: path.resolve(__dirname, ".."), encoding: "utf8", windowsHide: true });
  assert.deepEqual(JSON.parse(child), ["", "整理球网"]);
  await boards.appendEvent(board.id, user.id, { type: "point", player: "A", at: new Date().toISOString() });
  await assert.rejects(boards.updateBoardMeta(board.id, user.id, { loserPenalty: "改约定" }), { code: "BAD_REQUEST" });
  await assert.rejects(storage.devUpdateBoardMeta(board.id, user.id, { winnerReward: "补奖励" }), { code: "BAD_REQUEST" });
  const renamed = await boards.updateBoardMeta(board.id, user.id, { name: "只改比赛名" });
  assert.equal(renamed.loserPenalty, "整理球网");
  await boards.archiveBoard(board.id, user.id);
  assert.equal((await boards.getBoardRecord(board.id)).loserPenalty, "整理球网");
  await boards.restoreBoard(board.id, user.id);
  assert.equal((await boards.getBoardRecord(board.id)).loserPenalty, "整理球网");
});

legacyTest("黄牌和手动结束也会锁定约定，非法内容不会被写入", async () => {
  const user = await storage.devCreateGuestUser();
  await assert.rejects(boards.createBoard(user.id, { winnerReward: "长".repeat(101) }), { code: "BAD_REQUEST" });
  for (const event of [{ type: "card", player: "A", color: "yellow" }, { type: "finish" }]) {
    const board = await boards.createBoard(user.id, { loserPenalty: "收球" });
    await boards.appendEvent(board.id, user.id, { ...event, at: new Date().toISOString() });
    await assert.rejects(boards.updateBoardMeta(board.id, user.id, { loserPenalty: "" }), { code: "BAD_REQUEST" });
    assert.equal((await boards.getBoardRecord(board.id)).loserPenalty, "收球");
  }
});

legacyTest("SQLite 条件写入能挡住读取设置后才开始计分的并发请求", async (t) => {
  const user = await storage.devCreateGuestUser();
  const board = await boards.createBoard(user.id, { winnerReward: "原奖励" });
  const db = globalThis.__bdSqliteDb;
  const original = db.prepare.bind(db);
  let injected = false;
  const event = { type: "point", player: "A", at: new Date().toISOString() };
  t.mock.method(db, "prepare", (sql) => {
    const statement = original(sql);
    if (sql !== "SELECT * FROM boards WHERE id = ?") return statement;
    return { get: (...args) => {
      const row = statement.get(...args);
      if (!injected && args[0] === board.id) {
        injected = true;
        original("UPDATE boards SET events = ? WHERE id = ?").run(JSON.stringify([event]), board.id);
      }
      return row;
    } };
  });
  await assert.rejects(storage.devUpdateBoardMeta(board.id, user.id, { winnerReward: "临时改奖励" }), { code: "CONFLICT" });
  t.mock.restoreAll();
  const unchanged = await storage.devGetBoard(board.id);
  assert.equal(unchanged.winnerReward, "原奖励");
  assert.deepEqual(unchanged.events, [event]);
});

legacyTest("只在整场自然结束并确认后分配奖惩，撤回后同步撤销", async () => {
  const { getAgreementOutcome } = loadTs("lib/scoring.ts");
  const user = await storage.devCreateGuestUser();
  const board = await boards.createBoard(user.id, { targetScore: 1, bestOf: 3, requireConfirm: true, winnerReward: "选场地", loserPenalty: "收球" });
  const state = async () => deriveState(await boards.getBoardRecord(board.id));
  for (const [index, player] of ["A", "B", "A"].entries()) {
    for (let count = 0; count < 2; count++) await boards.appendEvent(board.id, user.id, { type: "point", player, at: new Date().toISOString() });
    assert.equal(getAgreementOutcome(await state()), null);
    await boards.appendEvent(board.id, user.id, { type: "confirm", at: new Date().toISOString() });
    if (index < 2) assert.equal(getAgreementOutcome(await state()), null);
  }
  assert.deepEqual(getAgreementOutcome(await state()), { winner: "A", loser: "B" });
  await boards.undoLastEvent(board.id, user.id);
  assert.equal(getAgreementOutcome(await state()), null);
  await boards.appendEvent(board.id, user.id, { type: "confirm", at: new Date().toISOString() });
  assert.deepEqual(getAgreementOutcome(await state()), { winner: "A", loser: "B" });
  const quick = await boards.createBoard(user.id, { targetScore: 1, bestOf: 1, requireConfirm: false });
  for (let count = 0; count < 2; count++) await boards.appendEvent(quick.id, user.id, { type: "point", player: "B", at: new Date().toISOString() });
  assert.deepEqual(getAgreementOutcome(deriveState(await boards.getBoardRecord(quick.id))), { winner: "B", loser: "A" });
});

legacyTest("提前结束即便存在领先方也不分配奖惩，平局同样不分配", async () => {
  const { getAgreementOutcome } = loadTs("lib/scoring.ts");
  const user = await storage.devCreateGuestUser();
  for (const leading of [false, true]) {
    const board = await boards.createBoard(user.id, {});
    if (leading) await boards.appendEvent(board.id, user.id, { type: "point", player: "B", at: new Date().toISOString() });
    const ended = await boards.appendEvent(board.id, user.id, { type: "finish", at: new Date().toISOString() });
    assert.equal(deriveState(ended).winner, leading ? "B" : "draw");
    assert.equal(getAgreementOutcome(deriveState(ended)), null);
  }
});

test("中文语音播报覆盖得分、局点、平分、局末、确认、结束与撤回", () => {
  const base = {
    id: "voice-board",
    name: "语音测试",
    playerA: "小林",
    playerB: "阿杰",
    targetScore: 21,
    bestOf: 3,
    firstServer: "A",
    requireConfirm: false,
    winnerReward: "",
    loserPenalty: "",
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
  };
  const at = (second) => new Date(Date.UTC(2026, 0, 1, 0, 0, second)).toISOString();
  const point = (player, second = 0) => ({ type: "point", player, at: at(second) });
  const state = (events, extra = {}) => deriveState({ ...base, ...extra, events });

  const idle = state([]);
  const one = state([point("A", 1)]);
  assert.equal(buildAnnouncement(idle, one), "小林得分，1 比 0");
  assert.equal(buildAnnouncement(one, one), null);
  assert.equal(
    buildAnnouncement(
      one,
      state([point("A", 1), { type: "card", player: "B", color: "yellow", at: at(2) }]),
    ),
    null,
  );
  assert.equal(buildAnnouncement(one, idle), "已撤回上一步，回到开球前");
  assert.equal(buildAnnouncement(state([point("A", 1), point("B", 2)]), one), "已撤回上一步，1 比 0");

  const nineteen = [];
  for (let index = 0; index < 19; index += 1) {
    nineteen.push(point("A", index * 2), point("B", index * 2 + 1));
  }
  const twentyNineteen = state([...nineteen, point("A", 40)]);
  assert.equal(twentyNineteen.gamePoint, "A");
  assert.equal(
    buildAnnouncement(state(nineteen), twentyNineteen),
    "小林得分，20 比 19，小林拿到局点",
  );

  const deuceBase = state([...nineteen, point("B", 41)]);
  const twentyTwenty = state([...nineteen, point("B", 41), point("A", 42)]);
  assert.equal(twentyTwenty.deuce, true);
  assert.equal(
    buildAnnouncement(deuceBase, twentyTwenty),
    "小林得分，20 比 20，平分",
  );

  const matchPoint = state([...nineteen, point("A", 43)], { bestOf: 1 });
  assert.equal(matchPoint.matchPoint, "A");
  assert.equal(
    buildAnnouncement(state(nineteen), matchPoint),
    "小林得分，20 比 19，小林拿到赛点",
  );

  const confirmBase = { targetScore: 2, bestOf: 3, requireConfirm: true };
  const pending = state([point("A", 1), point("A", 2)], confirmBase);
  assert.equal(buildAnnouncement(idle, pending), "本局结束，小林以 2 比 0 拿下");
  const confirmed = state(
    [point("A", 1), point("A", 2), { type: "confirm", at: at(3) }],
    confirmBase,
  );
  assert.equal(confirmed.gamesA, 1);
  assert.equal(buildAnnouncement(pending, confirmed), null);

  const finalPending = state(
    [point("A", 1), point("A", 2)],
    { targetScore: 2, bestOf: 1, requireConfirm: true },
  );
  const finalConfirmed = state(
    [point("A", 1), point("A", 2), { type: "confirm", at: at(3) }],
    { targetScore: 2, bestOf: 1, requireConfirm: true },
  );
  assert.equal(
    buildAnnouncement(finalPending, finalConfirmed),
    "比赛结束，小林获胜，局分 1 比 0",
  );

  const gameOne = state([point("A", 1)], { targetScore: 2, bestOf: 3 });
  const gameTwo = state([point("A", 1), point("A", 2)], { targetScore: 2, bestOf: 3 });
  assert.equal(
    buildAnnouncement(gameOne, gameTwo),
    "第 1 局结束，小林以 2 比 0 拿下",
  );

  const manual = state([point("A", 1), { type: "finish", at: at(2) }]);
  assert.equal(
    buildAnnouncement(one, manual),
    "比赛结束，小林获胜，当前比分 1 比 0",
  );
  assert.equal(
    buildAnnouncement(idle, state([{ type: "finish", at: at(1) }])),
    "比赛结束，双方战平",
  );

  const picked = pickChineseVoice([
    { lang: "en-US", name: "English" },
    { lang: "zh-TW", name: "Mandarin Taiwan" },
    { lang: "zh-CN", name: "Mandarin Cloud", localService: false },
    { lang: "zh-CN", name: "Mandarin Local", localService: true },
  ]);
  assert.equal(picked?.name, "Mandarin Local");
  assert.equal(pickChineseVoice([{ lang: "en-US", name: "English" }]), null);
  assert.equal(pickChineseVoice([]), null);
});

legacyTest("旧 SQLite 自动补列，原记录和比分保留，重复启动也兼容", () => {
  const legacyPath = path.join(temp, "legacy.db");
  const setup = `
    const {DatabaseSync}=require('node:sqlite');
    const db=new DatabaseSync(process.env.SQLITE_PATH);
    db.exec(\`CREATE TABLE boards (id TEXT PRIMARY KEY,owner_id TEXT NOT NULL,name TEXT NOT NULL,
      player_a TEXT NOT NULL,player_b TEXT NOT NULL,target_score INTEGER NOT NULL,best_of INTEGER NOT NULL,
      first_server TEXT NOT NULL,require_confirm INTEGER NOT NULL DEFAULT 1,archived_at TEXT,events TEXT NOT NULL,
      created_at TEXT NOT NULL,updated_at TEXT NOT NULL);
      INSERT INTO boards VALUES ('legacy-board','legacy-owner','old-match','A','B',21,3,'A',0,NULL,'[]','2026-01-01','2026-01-01');\`);
    db.close();
  `;
  const env = { ...process.env, SQLITE_PATH: legacyPath };
  execFileSync(process.execPath, ["-e", setup], { env, windowsHide: true });
  for (let index = 0; index < 2; index++) {
    const output = execFileSync(process.execPath, ["-e", `
      const s=require('./scripts/load-ts.cjs').createLoader()('lib/dev-store.ts');
      s.devGetBoard('legacy-board').then(b=>console.log(JSON.stringify([b.name,b.winnerReward,b.loserPenalty,b.events,b.restSeconds])));
    `], { cwd: path.resolve(__dirname, ".."), env, encoding: "utf8", windowsHide: true });
    assert.deepEqual(JSON.parse(output), ["old-match", "", "", [], 120]);
  }
});

test("约定组件隐藏空约定，正确展示结果、单项内容和安全转义", () => {
  const { renderToStaticMarkup } = require("react-dom/server");
  const { MatchAgreement } = loadTs("components/match-agreement.tsx");
  const board = { id: "render", name: "比赛", playerA: "甲", playerB: "乙", targetScore: 1, bestOf: 1, firstServer: "A", events: [], createdAt: "", updatedAt: "" };
  assert.equal(MatchAgreement({ board, state: deriveState(board) }), null);
  const agreed = { ...board, winnerReward: "<script>alert(1)</script>", loserPenalty: "收球" };
  const live = renderToStaticMarkup(MatchAgreement({ board: agreed, state: deriveState(agreed) }));
  assert.ok(live.includes("&lt;script&gt;"));
  assert.ok(!live.includes("<script>"));
  const ended = { ...agreed, events: [{ type: "point", player: "A", at: "2026-01-01" }, { type: "point", player: "A", at: "2026-01-01" }] };
  const complete = renderToStaticMarkup(MatchAgreement({ board: ended, state: deriveState(ended), compact: true }));
  assert.match(complete, /甲 的奖励/);
  assert.match(complete, /乙 的惩罚/);
  assert.ok(!complete.includes("<details open"));
  const manual = { ...agreed, events: [{ type: "finish", at: "2026-01-01" }] };
  const noResult = renderToStaticMarkup(MatchAgreement({ board: manual, state: deriveState(manual) }));
  assert.match(noResult, /不自动判定奖惩/);
  assert.doesNotMatch(noResult, /甲 的奖励|乙 的惩罚/);
  const rewardOnly = { ...ended, loserPenalty: "" };
  assert.doesNotMatch(renderToStaticMarkup(MatchAgreement({ board: rewardOnly, state: deriveState(rewardOnly) })), /的惩罚/);
});

function supabaseBoardHarness(row, conflict = false) {
  const calls = [];
  const supabase = { from: () => {
    let changes;
    const query = {
      select: () => query,
      eq: (...args) => { calls.push(["eq", ...args]); return query; },
      insert: (value) => { changes = value; calls.push(["insert", value]); return query; },
      update: (value) => { changes = value; calls.push(["update", value]); return query; },
      single: async () => ({ data: { ...row, ...changes }, error: null }),
      maybeSingle: async () => ({ data: changes && conflict ? null : { ...row, ...changes }, error: null }),
    };
    return query;
  } };
  const driver = createLoader({ "@/lib/supabase/server": { getSupabaseServer: async () => supabase } })("lib/drivers/supabase.ts");
  return { driver, calls };
}

legacyTest("Supabase 读写约定兼容空字段，修改带比赛状态和版本条件", async () => {
  const row = { id: "cloud-board", owner_id: "owner", name: "比赛", player_a: "甲", player_b: "乙", target_score: 21, best_of: 3, first_server: "A", require_confirm: true, rest_seconds: 90, archived_at: null, events: [], created_at: "now", updated_at: "before" };
  const { normalizeNewBoard, normalizePatch } = loadTs("lib/scoring.ts");
  const { driver, calls } = supabaseBoardHarness(row);
  assert.equal((await driver.sbGetBoard(row.id)).winnerReward, "");
  assert.equal((await driver.sbGetBoard(row.id)).restSeconds, 90);
  const created = await driver.sbCreateBoard("owner", normalizeNewBoard({ winnerReward: "选场地", loserPenalty: "收球", restSeconds: 75 }));
  assert.equal(created.winnerReward, "选场地");
  assert.equal(created.loserPenalty, "收球");
  assert.equal(created.restSeconds, 75);
  assert.ok(calls.some((call) => call[0] === "insert" && call[1].rest_seconds === 75));
  const patch = normalizePatch({ name: "比赛", playerA: "甲", playerB: "乙", requireConfirm: true, restSeconds: 30, winnerReward: "新奖励", loserPenalty: "新惩罚" });
  const updated = await driver.sbUpdateBoardMeta(row.id, "owner", patch);
  assert.equal(updated.loserPenalty, "新惩罚");
  assert.equal(updated.restSeconds, 30);
  assert.ok(calls.some((call) => call[0] === "update" && call[1].rest_seconds === 30));
  assert.ok(calls.some((call) => call[0] === "eq" && call[1] === "events" && call[2] === "[]"));
  assert.ok(calls.some((call) => call[0] === "eq" && call[1] === "updated_at" && call[2] === "before"));
  const concurrent = supabaseBoardHarness(row, true);
  await assert.rejects(concurrent.driver.sbUpdateBoardMeta(row.id, "owner", patch), { code: "CONFLICT" });
  const started = supabaseBoardHarness({ ...row, winner_reward: "原奖励", events: [{ type: "point", player: "A", at: "now" }] });
  await assert.rejects(started.driver.sbUpdateBoardMeta(row.id, "owner", patch), { code: "BAD_REQUEST" });
  assert.ok(!started.calls.some((call) => call[0] === "update"));

  const restStarted = supabaseBoardHarness({ ...row, winner_reward: "原奖励", events: [{ type: "point", player: "A", at: "now" }] });
  const restOnly = normalizePatch({ name: "比赛", playerA: "甲", playerB: "乙", requireConfirm: true, restSeconds: 30, winnerReward: "原奖励", loserPenalty: "" });
  const restChanged = await restStarted.driver.sbUpdateBoardMeta(row.id, "owner", restOnly);
  assert.equal(restChanged.restSeconds, 30);
  assert.ok(restStarted.calls.some((call) => call[0] === "update" && call[1].rest_seconds === 30));
});

function bigScreenHarness(board) {
  const values = [];
  let cursor = 0;
  let effects = [];
  const refs = [];
  let refCursor = 0;
  const { BigScreen } = createLoader({
    react: {
      useState: (initial) => {
        const index = cursor++;
        if (!(index in values)) values[index] = typeof initial === "function" ? initial() : initial;
        return [values[index], (next) => { values[index] = typeof next === "function" ? next(values[index]) : next; }];
      },
      useRef: (value) => {
        const index = refCursor++;
        return refs[index] ?? (refs[index] = { current: value });
      },
      useMemo: (fn) => fn(),
      useEffect: (fn) => effects.push(fn),
    },
    "next/link": ({ children, ...props }) => require("react").createElement("a", props, children),
    "@/components/icons": loadTs("components/icons.tsx"),
    "@/components/match-agreement": loadTs("components/match-agreement.tsx"),
    "@/lib/use-screen-wake-lock": { useScreenWakeLock: () => false },
    "@/lib/use-board-poll": { useBoardPoll: () => ({ board, setBoard() {}, pause() {}, resume() {} }) },
  })("components/big-screen.tsx");
  return {
    render(canEdit = true) {
      cursor = 0;
      refCursor = 0;
      effects = [];
      return BigScreen({ initial: board, canEdit });
    },
    agreementEffect: () => effects[1](),
  };
}

function screenNodes(node) {
  if (Array.isArray(node)) return node.flatMap(screenNodes);
  if (!node || typeof node !== "object") return [];
  return [node, ...screenNodes(node.props?.children)];
}

test("大屏约定在比分区内切换，返回和 Escape 均关闭，不产生遮挡按钮的浮层", () => {
  const board = { id: "screen-layout", name: "比赛", playerA: "甲", playerB: "乙", targetScore: 21, bestOf: 3, firstServer: "A", events: [{ type: "point", player: "A", at: "2026-01-01" }], createdAt: "", updatedAt: "", winnerReward: "选场地", loserPenalty: "收球" };
  const harness = bigScreenHarness(board);
  const find = (tree, name) => screenNodes(tree).find((node) => node.props?.className?.split(" ").includes(name));
  const trigger = (tree) => screenNodes(tree).find((node) => node.type === "button" && node.props["aria-controls"] === "screen-agreement");
  let tree = harness.render();
  assert.equal(find(tree, "big-screen-score-grid").props.hidden, false);
  assert.equal(find(tree, "big-screen-agreement-view").props.hidden, true);
  assert.equal(trigger(tree).props["aria-expanded"], false);
  trigger(tree).props.onClick();
  tree = harness.render();
  assert.equal(find(tree, "big-screen-score-grid").props.hidden, true);
  assert.equal(find(tree, "big-screen-agreement-view").props.hidden, false);
  assert.equal(trigger(tree).props["aria-expanded"], true);
  tree.props.onTouchStart({ get touches() { assert.fail("查看约定时不能启动撤回手势"); } });
  const close = screenNodes(find(tree, "big-screen-agreement-view")).find((node) => node.type === "button");
  close.props.onClick();
  assert.equal(trigger(harness.render()).props["aria-expanded"], false);
  trigger(harness.render()).props.onClick();
  harness.render();
  const previous = globalThis.window;
  let keyHandler;
  try {
    globalThis.window = {
      addEventListener: (type, handler) => { assert.equal(type, "keydown"); keyHandler = handler; },
      removeEventListener: (type, handler) => { assert.equal(type, "keydown"); assert.equal(handler, keyHandler); },
    };
    const cleanup = harness.agreementEffect();
    keyHandler({ key: "Escape" });
    assert.equal(trigger(harness.render()).props["aria-expanded"], false);
    cleanup();
  } finally {
    if (previous === undefined) delete globalThis.window;
    else globalThis.window = previous;
  }
  const { renderToStaticMarkup } = require("react-dom/server");
  const { MatchAgreement } = loadTs("components/match-agreement.tsx");
  assert.doesNotMatch(renderToStaticMarkup(MatchAgreement({ board, state: deriveState(board), compact: true })), /bottom-full|position:\s*absolute/);
});

test("大屏待确认、结束和围观模式仍保留正确按钮及整场奖惩结果", () => {
  const { renderToStaticMarkup } = require("react-dom/server");
  const base = { id: "screen-states", name: "比赛", playerA: "甲", playerB: "乙", targetScore: 1, bestOf: 1, firstServer: "A", requireConfirm: true, events: [], createdAt: "", updatedAt: "", winnerReward: "选场地", loserPenalty: "收球" };
  const pending = { ...base, events: ["A", "A"].map((player) => ({ type: "point", player, at: "2026-01-01" })) };
  const completed = { ...pending, events: [...pending.events, { type: "confirm", at: "2026-01-01" }] };
  const pendingHtml = renderToStaticMarkup(bigScreenHarness(pending).render());
  assert.match(pendingHtml, /确认本局/);
  assert.match(pendingHtml, /待确认/);
  const completeHtml = renderToStaticMarkup(bigScreenHarness(completed).render());
  assert.match(completeHtml, /甲 的奖励/);
  assert.match(completeHtml, /乙 的惩罚/);
  assert.match(completeHtml, /查看约定结果/);
  assert.doesNotMatch(completeHtml, /确认本局/);
  const spectatorHtml = renderToStaticMarkup(bigScreenHarness(pending).render(false));
  assert.doesNotMatch(spectatorHtml, /big-screen-controls|加 1 分/);
  assert.match(spectatorHtml, /查看整场约定/);
  assert.doesNotMatch(renderToStaticMarkup(bigScreenHarness({ ...base, winnerReward: "", loserPenalty: "" }).render()), /screen-agreement/);
});

test("大屏提供默认关闭的中文语音播报开关", () => {
  const { renderToStaticMarkup } = require("react-dom/server");
  const board = {
    id: "voice-toggle",
    name: "比赛",
    playerA: "甲",
    playerB: "乙",
    targetScore: 21,
    bestOf: 3,
    firstServer: "A",
    events: [{ type: "point", player: "A", at: "2026-01-01" }],
    createdAt: "2026-01-01",
    updatedAt: "2026-01-01",
  };
  const html = renderToStaticMarkup(bigScreenHarness(board).render(false));
  assert.match(html, /aria-label="开启语音播报"/);
  assert.match(html, /aria-pressed="false"/);
  assert.match(html, /big-screen-header-actions/);
});

test("逐球走势记录跨局净胜分、当前局分差与局间分隔", () => {
  const base = {
    id: "trend-board",
    name: "走势",
    playerA: "甲",
    playerB: "乙",
    targetScore: 2,
    bestOf: 3,
    firstServer: "A",
    requireConfirm: false,
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
  };
  const point = (player, second) => ({
    type: "point",
    player,
    at: new Date(Date.UTC(2026, 0, 1, 0, 0, second)).toISOString(),
  });
  const events = [
    point("A", 0),
    point("A", 10),
    point("B", 20),
    point("B", 30),
    point("A", 40),
    point("B", 50),
    point("A", 60),
    point("A", 70),
  ];
  const state = deriveState({ ...base, events });
  assert.equal(state.status, "finished");
  assert.equal(state.gamesA, 2);
  assert.equal(state.gamesB, 1);
  assert.deepEqual(state.gameBreaks, [2, 4, 8]);
  assert.equal(state.trend.length, 8);
  assert.deepEqual(state.trend[0], { diff: 1, gameDiff: 1, game: 1, scorer: "A" });
  assert.deepEqual(state.trend[3], { diff: 0, gameDiff: -2, game: 2, scorer: "B" });
  assert.deepEqual(state.trend[7], { diff: 2, gameDiff: 2, game: 3, scorer: "A" });
  assert.equal(state.startedAt, events[0].at);
  assert.equal(state.finishedAt, events[7].at);

  const pending = deriveState({
    ...base,
    requireConfirm: true,
    events: [point("A", 0), point("A", 10)],
  });
  assert.deepEqual(pending.pendingGame, { a: 2, b: 0, winner: "A" });
  assert.equal(pending.trend.length, 2);
  assert.deepEqual(pending.gameBreaks, []);
  const confirmed = deriveState({
    ...base,
    requireConfirm: true,
    events: [point("A", 0), point("A", 10), { type: "confirm", at: point("A", 20).at }],
  });
  assert.equal(confirmed.trend.length, 2);
  assert.deepEqual(confirmed.gameBreaks, [2]);
});

test("赛后战报统计最长连得、最大分差、领先易手与逆转", () => {
  const base = {
    id: "summary-board",
    name: "战报",
    playerA: "甲",
    playerB: "乙",
    targetScore: 5,
    bestOf: 1,
    firstServer: "A",
    requireConfirm: false,
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
  };
  const point = (player, second) => ({
    type: "point",
    player,
    at: new Date(Date.UTC(2026, 0, 1, 0, 0, second)).toISOString(),
  });
  const events = [];
  let second = 0;
  for (let index = 0; index < 4; index += 1) events.push(point("A", second++));
  for (let index = 0; index < 6; index += 1) events.push(point("B", second++));
  const state = deriveState({ ...base, events });
  assert.equal(state.winner, "B");
  const summary = summarizeMatch(state);
  assert.equal(summary.longestRun, 6);
  assert.equal(summary.longestRunSide, "B");
  assert.equal(summary.biggestLead, 4);
  assert.equal(summary.biggestLeadSide, "A");
  assert.equal(summary.leadChanges, 1);
  assert.equal(summary.comeback, true);
  assert.equal(summary.totalPoints, 10);
  assert.equal(summary.durationMs, 9_000);
});

test("大屏待机二维码能生成内联 SVG", () => {
  const { renderToStaticMarkup } = require("react-dom/server");
  const { BoardQr } = loadTs("components/board-qr.tsx");
  const html = renderToStaticMarkup(
    BoardQr({ value: "https://example.com/boards/test", className: "h-full w-full" }),
  );
  assert.match(html, /<svg/);
  assert.match(html, /aria-label="扫码打开记分牌控制台"/);
  assert.match(html, /<path d="M/);
  assert.equal(BoardQr({ value: "" }), null);
});

test("大屏三态：待机显示二维码与开球提示，结束显示彩带战报", () => {
  const { renderToStaticMarkup } = require("react-dom/server");
  const { BigScreenIdle } = loadTs("components/big-screen-idle.tsx");
  const base = {
    id: "three-states",
    name: "三态",
    playerA: "甲",
    playerB: "乙",
    targetScore: 2,
    bestOf: 1,
    firstServer: "A",
    requireConfirm: false,
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
  };
  const point = (player, second) => ({
    type: "point",
    player,
    at: new Date(Date.UTC(2026, 0, 1, 0, 0, second)).toISOString(),
  });
  const idleState = deriveState({ ...base, targetScore: 21, bestOf: 3, events: [] });

  const idleHtml = renderToStaticMarkup(
    BigScreenIdle({
      state: idleState,
      canEdit: false,
      controllerUrl: "https://example.com/boards/test",
      voiceEnabled: false,
      voiceSupported: true,
      onEnableVoice() {},
      onPoint() {},
    }),
  );
  assert.match(idleHtml, /准备开球/);
  assert.match(idleHtml, /等待场上开球/);
  assert.match(idleHtml, /扫码计分/);
  assert.match(idleHtml, /<svg/);
  assert.match(idleHtml, /开启中文语音播报/);
  assert.doesNotMatch(idleHtml, /\+1 开球/);

  const editHtml = renderToStaticMarkup(
    BigScreenIdle({
      state: idleState,
      canEdit: true,
      controllerUrl: "",
      voiceEnabled: true,
      voiceSupported: true,
      onEnableVoice() {},
      onPoint() {},
    }),
  );
  assert.match(editHtml, /\+1 开球/);
  assert.match(editHtml, /语音播报已开启/);

  const find = (tree, name) =>
    screenNodes(tree).find((node) =>
      node.props?.className?.split(" ").includes(name),
    );
  const idleTree = bigScreenHarness({ ...base, events: [] }).render(false);
  assert.equal(find(idleTree, "big-screen-score-grid").props.hidden, true);

  const playingTree = bigScreenHarness({ ...base, events: [point("A", 0)] }).render(false);
  assert.equal(find(playingTree, "big-screen-score-grid").props.hidden, false);
  const playingHtml = renderToStaticMarkup(playingTree);
  assert.doesNotMatch(playingHtml, /准备开球|比赛战报/);

  const finishedTree = bigScreenHarness({
    ...base,
    events: [point("A", 0), point("A", 1)],
  }).render(false);
  assert.equal(find(finishedTree, "big-screen-score-grid").props.hidden, true);
  const finishedHtml = renderToStaticMarkup(finishedTree);
  assert.match(finishedHtml, /比赛战报/);
  assert.match(finishedHtml, /甲<\/span>\s*获胜/);
  assert.match(finishedHtml, /最长连得/);
  assert.match(finishedHtml, /最大分差/);
  assert.match(finishedHtml, /confetti-piece/);
  assert.doesNotMatch(finishedHtml, /准备开球/);
});

test("记分牌卡片走势图按领先方着色并标出局间分隔", () => {
  const { renderToStaticMarkup } = require("react-dom/server");
  const { ScoreSparkline } = loadTs("components/score-sparkline.tsx");
  const props = {
    gameBreaks: [2],
    playerA: "小林",
    playerB: "阿杰",
    id: "cards",
  };
  const leading = renderToStaticMarkup(
    ScoreSparkline({
      ...props,
      trend: [
        { diff: 1, gameDiff: 1, game: 1, scorer: "A" },
        { diff: 2, gameDiff: 2, game: 1, scorer: "A" },
        { diff: 1, gameDiff: -1, game: 2, scorer: "B" },
      ],
    }),
  );
  assert.match(leading, /viewBox="0 0 100 30"/);
  assert.match(leading, /h-\[30px\]/);
  assert.match(leading, /aria-label="小林 领先"/);
  assert.match(leading, /#c9f65a/);
  assert.match(leading, /#5eead4/);
  assert.match(leading, /stroke-dasharray="2 2"/);
  assert.match(leading, /spark-cards-top/);

  const trailing = renderToStaticMarkup(
    ScoreSparkline({
      ...props,
      gameBreaks: [],
      trend: [{ diff: -1, gameDiff: -1, game: 1, scorer: "B" }],
    }),
  );
  assert.match(trailing, /aria-label="阿杰 领先"/);

  const empty = renderToStaticMarkup(
    ScoreSparkline({ ...props, trend: [], gameBreaks: [] }),
  );
  assert.match(empty, /aria-label="暂无比分走势"/);
  assert.match(empty, /h-\[30px\]/);
});

legacyTest("局间休息秒数默认 120、支持 0-600 并允许比赛中修改", async () => {
  const { normalizeNewBoard, normalizePatch, normalizeRestSeconds } = loadTs("lib/scoring.ts");
  assert.equal(normalizeRestSeconds(undefined), 120);
  assert.equal(normalizeRestSeconds(0), 0);
  assert.equal(normalizeRestSeconds(600), 600);
  assert.equal(normalizeRestSeconds(601), 120);
  assert.equal(normalizeRestSeconds(-1), 120);
  assert.equal(normalizeRestSeconds(12.5), 120);
  assert.equal(normalizeNewBoard({}).restSeconds, 120);
  assert.equal(normalizeNewBoard({ restSeconds: 90 }).restSeconds, 90);
  assert.equal(normalizePatch({ restSeconds: 300 }).restSeconds, 300);

  const user = await storage.devCreateGuestUser();
  const other = await storage.devCreateGuestUser();
  const board = await boards.createBoard(user.id, { restSeconds: 90 });
  assert.equal(board.restSeconds, 90);
  const patched = await boards.updateBoardMeta(board.id, user.id, { restSeconds: 45 });
  assert.equal(patched.restSeconds, 45);
  await boards.appendEvent(board.id, user.id, {
    type: "point",
    player: "A",
    at: new Date().toISOString(),
  });
  const during = await boards.updateBoardMeta(board.id, user.id, { restSeconds: 0 });
  assert.equal(during.restSeconds, 0);
  await assert.rejects(
    boards.updateBoardMeta(board.id, other.id, { restSeconds: 60 }),
    { code: "FORBIDDEN" },
  );
  const child = execFileSync(process.execPath, ["-e", `
    const s=require('./scripts/load-ts.cjs').createLoader()('lib/dev-store.ts');
    s.devGetBoard('${board.id}').then(b=>console.log(JSON.stringify(b.restSeconds)));
  `], { cwd: path.resolve(__dirname, ".."), encoding: "utf8", windowsHide: true });
  assert.equal(JSON.parse(child), 0);
});

test("21 分制 11 分记录技术暂停，局末记录休息起点", () => {
  const at = (second) => new Date(Date.UTC(2026, 0, 1, 0, 0, second)).toISOString();
  const point = (player, second) => ({ type: "point", player, at: at(second) });
  const base = {
    id: "rhythm-state",
    name: "节奏",
    playerA: "甲",
    playerB: "乙",
    targetScore: 21,
    bestOf: 3,
    firstServer: "A",
    requireConfirm: false,
    events: [],
    createdAt: at(0),
    updatedAt: at(0),
  };
  const eleven = Array.from({ length: 11 }, (_, index) => point("A", index));
  const state = deriveState({ ...base, events: eleven });
  assert.equal(state.technicalTimeoutAt, at(10));
  assert.equal(state.lastPointAt, at(10));
  assert.equal(state.gameEndedAt, null);

  const twelfth = deriveState({ ...base, events: [...eleven, point("B", 11)] });
  assert.equal(twelfth.technicalTimeoutAt, at(10));
  assert.equal(twelfth.lastPointAt, at(11));

  assert.equal(deriveState({ ...base, targetScore: 15, events: eleven }).technicalTimeoutAt, null);

  const gameEnd = deriveState({
    ...base,
    targetScore: 2,
    events: [point("A", 20), point("A", 21)],
  });
  assert.equal(gameEnd.gameScores.length, 1);
  assert.equal(gameEnd.gameEndedAt, at(21));
  assert.equal(gameEnd.technicalTimeoutAt, null);
});

test("比赛节奏提示：技术暂停、决胜局交换场地、局间休息与跳过", () => {
  const at = (second) => new Date(Date.UTC(2026, 0, 1, 0, 0, second)).toISOString();
  const point = (player, second) => ({ type: "point", player, at: at(second) });
  const base = {
    id: "rhythm",
    name: "节奏",
    playerA: "甲",
    playerB: "乙",
    targetScore: 21,
    bestOf: 3,
    firstServer: "A",
    requireConfirm: false,
    events: [],
    createdAt: at(0),
    updatedAt: at(0),
  };

  const eleven = Array.from({ length: 11 }, (_, index) => point("A", index));
  const technical = deriveState({ ...base, events: eleven });
  const trigger = new Date(technical.technicalTimeoutAt).getTime();
  const first = getMatchRhythm({ state: technical, restSeconds: 120, now: trigger + 10_000 });
  assert.ok(first);
  assert.equal(first.kind, "technical");
  assert.equal(first.remainingMs, 50_000);
  assert.equal(first.changeEnds, false);
  assert.equal(getMatchRhythm({ state: technical, restSeconds: 120, now: trigger + 60_000 }), null);
  assert.equal(
    getMatchRhythm({ state: technical, restSeconds: 120, now: trigger + 10_000, skipped: [first.key] }),
    null,
  );
  const next = deriveState({ ...base, events: [...eleven, point("B", 20)] });
  assert.equal(getMatchRhythm({ state: next, restSeconds: 120, now: trigger + 10_000 }), null);

  const gameOne = Array.from({ length: 21 }, (_, index) => point("A", index));
  const gameTwo = Array.from({ length: 21 }, (_, index) => point("B", 100 + index));
  const gameThree = Array.from({ length: 11 }, (_, index) => point("A", 200 + index));
  const deciding = deriveState({ ...base, events: [...gameOne, ...gameTwo, ...gameThree] });
  assert.equal(deciding.gamesA, 1);
  assert.equal(deciding.gamesB, 1);
  assert.equal(deciding.gameNumber, 3);
  const decidingInterval = getMatchRhythm({
    state: deciding,
    restSeconds: 120,
    now: new Date(deciding.technicalTimeoutAt).getTime() + 5_000,
  });
  assert.equal(decidingInterval?.kind, "technical");
  assert.equal(decidingInterval?.changeEnds, true);

  const restBase = { ...base, targetScore: 2, bestOf: 3 };
  const gameEnd = deriveState({
    ...restBase,
    events: [point("A", 300), point("A", 301)],
  });
  const restStart = new Date(gameEnd.gameEndedAt).getTime();
  const rest = getMatchRhythm({ state: gameEnd, restSeconds: 120, now: restStart + 30_000 });
  assert.ok(rest);
  assert.equal(rest.kind, "rest");
  assert.equal(rest.remainingMs, 90_000);
  assert.equal(rest.changeEnds, true);
  assert.equal(
    getMatchRhythm({ state: gameEnd, restSeconds: 60, now: restStart + 30_000 })?.remainingMs,
    30_000,
  );
  assert.equal(getMatchRhythm({ state: gameEnd, restSeconds: 0, now: restStart + 30_000 }), null);
  assert.equal(
    getMatchRhythm({ state: gameEnd, restSeconds: 120, now: restStart + 30_000, skipped: [rest.key] }),
    null,
  );

  const started = deriveState({
    ...restBase,
    events: [point("A", 300), point("A", 301), point("B", 302)],
  });
  assert.equal(getMatchRhythm({ state: started, restSeconds: 120, now: restStart + 30_000 }), null);

  const finished = deriveState({
    ...base,
    targetScore: 2,
    bestOf: 1,
    events: [point("A", 400), point("A", 401)],
  });
  assert.equal(finished.status, "finished");
  assert.equal(
    getMatchRhythm({
      state: finished,
      restSeconds: 120,
      now: new Date(finished.gameEndedAt).getTime() + 10_000,
    }),
    null,
  );
});

test("发球区小地图按发球方分数奇偶切换左右区", () => {
  const { renderToStaticMarkup } = require("react-dom/server");
  const { ServiceCourt } = loadTs("components/service-court.tsx");
  assert.equal(serviceCourtForScore(0), "right");
  assert.equal(serviceCourtForScore(1), "left");
  assert.equal(serviceCourtForScore(2), "right");
  assert.equal(serviceCourtForScore(11), "left");

  const even = renderToStaticMarkup(ServiceCourt({ serverScore: 0, side: "A" }));
  assert.match(even, /data-court="right"/);
  assert.match(even, /aria-label="发球方在右发球区，接发球方在斜对角"/);
  assert.match(even, /#c9f65a/);
  assert.match(even, /#5eead4/);

  const odd = renderToStaticMarkup(ServiceCourt({ serverScore: 1, side: "B" }));
  assert.match(odd, /data-court="left"/);
  assert.match(odd, /aria-label="发球方在左发球区，接发球方在斜对角"/);
});

test("大屏节奏条可跳过，发球区跟随比分切换", () => {
  const { renderToStaticMarkup } = require("react-dom/server");
  const { MatchRhythm } = loadTs("components/match-rhythm.tsx");
  const interval = {
    kind: "technical",
    key: "technical:1:test",
    remainingMs: 47_000,
    totalMs: 60_000,
    changeEnds: true,
  };
  const rhythmHtml = renderToStaticMarkup(MatchRhythm({ interval, onSkip() {} }));
  assert.match(rhythmHtml, /技术暂停/);
  assert.match(rhythmHtml, /00:47/);
  assert.match(rhythmHtml, /交换场地/);
  assert.match(rhythmHtml, /跳过/);
  assert.equal(MatchRhythm({ interval: null, onSkip() {} }), null);

  const now = Date.now();
  const point = (player, offset) => ({
    type: "point",
    player,
    at: new Date(now + offset).toISOString(),
  });
  const board = {
    id: "rhythm-screen",
    name: "节奏",
    playerA: "甲",
    playerB: "乙",
    targetScore: 21,
    bestOf: 1,
    firstServer: "A",
    requireConfirm: false,
    events: Array.from({ length: 11 }, (_, index) => point("A", -10_000 + index * 500)),
    createdAt: new Date(now).toISOString(),
    updatedAt: new Date(now).toISOString(),
  };
  const screenHtml = renderToStaticMarkup(bigScreenHarness(board).render(false));
  assert.match(screenHtml, /技术暂停/);
  assert.match(screenHtml, /交换场地/);
  assert.match(screenHtml, /data-court="left"/);
});

test("可信代理头按顺序解析，IPv4/IPv6 均规范化", () => {
  const { getClientIp } = loadTs("lib/request-ip.ts");
  const request = (headers) => new Request("http://localhost/api", { headers });
  assert.equal(
    getClientIp(request({ "cf-connecting-ip": "120.24.78.68", "x-forwarded-for": "10.0.0.1" })),
    "120.24.78.68",
  );
  assert.equal(
    getClientIp(request({ "x-forwarded-for": "::ffff:120.24.78.68, 10.0.0.1" })),
    "120.24.78.68",
  );
  assert.equal(
    getClientIp(request({ "x-forwarded-for": "unknown, 240e:47d:c20:1627:30a3:ba0d:a5e6:ec19" })),
    "240e:47d:c20:1627:30a3:ba0d:a5e6:ec19",
  );
  assert.equal(getClientIp(request({})), null);
});

test("本机和内网 IP 不解析属地", () => {
  const { resolveIpLocation, resolveIpLocationDetail } = loadTs(
    "lib/ip-location.ts",
  );
  for (const ip of [null, "127.0.0.1", "::1", "10.0.0.1", "192.168.1.2", "fe80::1"]) {
    assert.equal(resolveIpLocation(ip), null, String(ip));
    assert.equal(resolveIpLocationDetail(ip), null, String(ip));
  }
});

legacyTest("帖子/评论公开属地，完整 IP 与详细归属地仅保存在私有表并随内容删除", async () => {
  const forum = loadTs("lib/forum.ts");
  const { resolveIpLocationDetail } = loadTs("lib/ip-location.ts");
  const detail = resolveIpLocationDetail("120.24.78.68");
  assert.ok(detail && detail.includes("广东"), `详细归属地应包含广东：${detail}`);
  const meta = {
    ip: "120.24.78.68",
    ipLocation: "广东",
    ipLocationDetail: detail,
  };
  const thread = await forum.createThread(
    "ip-user",
    "球友",
    { title: "IP 归属测试", content: "测试内容" },
    meta,
  );
  assert.equal(thread.ipLocation, "广东");
  assert.equal(Object.hasOwn(thread, "ip"), false);

  const listed = await forum.listThreads("IP 归属测试");
  assert.equal(listed[0].ipLocation, "广东");

  const comment = await forum.createComment(
    thread.id,
    "ip-user",
    "球友",
    { content: "评论内容", parentId: null },
    meta,
  );
  assert.equal(comment.ipLocation, "广东");
  assert.equal(Object.hasOwn(comment, "ip"), false);

  const comments = await forum.listComments(thread.id);
  assert.equal(comments[0].ipLocation, "广东");

  const db = globalThis.__bdSqliteDb;
  assert.equal(
    db.prepare("SELECT ip FROM thread_ip_records WHERE thread_id = ?").get(thread.id).ip,
    "120.24.78.68",
  );
  assert.equal(
    db.prepare("SELECT ip FROM comment_ip_records WHERE comment_id = ?").get(comment.id).ip,
    "120.24.78.68",
  );
  assert.equal(
    db.prepare("SELECT ip_text FROM thread_ip_records WHERE thread_id = ?").get(thread.id).ip_text,
    detail,
    "ip_text 保存详细归属地",
  );
  assert.equal(
    db.prepare("SELECT ip_text FROM comment_ip_records WHERE comment_id = ?").get(comment.id).ip_text,
    detail,
  );

  await forum.deleteComment(comment.id, "ip-user");
  assert.equal(
    db.prepare("SELECT COUNT(*) AS c FROM comment_ip_records WHERE comment_id = ?").get(comment.id).c,
    0,
  );

  const listedAfter = await forum.listThreads("IP 归属测试");
  assert.equal(listedAfter[0].ipLocation, "广东");
});

legacyTest("图片附件：压缩缩略图、挂到帖子与评论、删除内容清理文件", async () => {
  const sharp = require("sharp");
  const forum = loadTs("lib/forum.ts");
  const attachments = loadTs("lib/forum-attachments.ts");
  const png = await sharp({
    create: {
      width: 8,
      height: 8,
      channels: 3,
      background: { r: 200, g: 40, b: 40 },
    },
  })
    .png()
    .toBuffer();
  const asFile = (name) => new File([png], name, { type: "image/png" });
  const uploadDir = path.join(temp, "uploads", "forum");
  const user = { id: "img-user", email: null, name: "球友", isGuest: true };
  const meta = { ip: null, ipLocation: null };

  await assert.rejects(
    forum.createThread(user.id, user.name, { title: "空帖", content: "" }, meta),
    /内容和图片不能同时为空/,
  );
  await assert.rejects(
    attachments.createUploadedAttachment(
      user,
      new File([Buffer.from("hello")], "a.txt", { type: "text/plain" }),
    ),
    /仅支持/,
  );

  const uploaded = await attachments.createUploadedAttachment(user, asFile("dot.png"));
  assert.match(uploaded.url, /^\/api\/forum\/media\//);
  assert.match(uploaded.thumbUrl, /\?v=thumb$/);
  assert.ok(uploaded.size > 0);
  assert.equal((await fs.promises.readdir(uploadDir)).length, 2, "原图与缩略图各存一份");

  const thread = await forum.createThread(
    user.id,
    user.name,
    { title: "带图帖", content: "", attachmentIds: [uploaded.id] },
    meta,
  );
  assert.equal(thread.attachments.length, 1);
  assert.equal(thread.attachments[0].id, uploaded.id);

  await assert.rejects(
    forum.createThread(
      user.id,
      user.name,
      { title: "重复用图", content: "x", attachmentIds: [uploaded.id] },
      meta,
    ),
    /图片不存在或已被使用/,
  );

  const commentImage = await attachments.createUploadedAttachment(user, asFile("c.png"));
  const comment = await forum.createComment(
    thread.id,
    user.id,
    user.name,
    { content: "", parentId: null, attachmentIds: [commentImage.id] },
    meta,
  );
  assert.equal(comment.attachments.length, 1);
  assert.equal((await forum.listComments(thread.id))[0].attachments[0].id, commentImage.id);
  assert.equal((await fs.promises.readdir(uploadDir)).length, 4);

  await forum.deleteThread(thread.id, user.id);
  assert.equal((await fs.promises.readdir(uploadDir)).length, 0, "删帖后清理帖子和评论图片");
});

legacyTest("游客清理会删除帖子、他人评论与暂存图片的文件", async () => {
  const sharp = require("sharp");
  const forum = loadTs("lib/forum.ts");
  const attachments = loadTs("lib/forum-attachments.ts");
  const users = loadTs("lib/dev-store.ts");
  const png = await sharp({
    create: {
      width: 8,
      height: 8,
      channels: 3,
      background: { r: 40, g: 40, b: 200 },
    },
  })
    .png()
    .toBuffer();
  const uploadDir = path.join(temp, "uploads", "forum");
  const meta = { ip: null, ipLocation: null };

  const guest = await users.devCreateGuestUser();
  const other = { id: "other-user", email: null, name: "球友", isGuest: true };
  const guestImage = await attachments.createUploadedAttachment(
    guest,
    new File([png], "g.png", { type: "image/png" }),
  );
  const thread = await forum.createThread(
    guest.id,
    guest.name,
    { title: "游客帖", content: "", attachmentIds: [guestImage.id] },
    meta,
  );
  const otherImage = await attachments.createUploadedAttachment(
    other,
    new File([png], "o.png", { type: "image/png" }),
  );
  await forum.createComment(
    thread.id,
    other.id,
    other.name,
    { content: "", parentId: null, attachmentIds: [otherImage.id] },
    meta,
  );
  const staged = await attachments.createUploadedAttachment(
    guest,
    new File([png], "s.png", { type: "image/png" }),
  );
  assert.equal((await fs.promises.readdir(uploadDir)).length, 6);

  await users.devDeleteGuestUser(guest.id);
  assert.equal((await fs.promises.readdir(uploadDir)).length, 0, "游客清理后图片文件全部清理");
  assert.equal(await forum.getAttachment(staged.id), null);
});

legacyTest("暂存图片清理按批次进行，不会删除未取出的行", async () => {
  const attachments = loadTs("lib/forum-attachments.ts");
  const db = globalThis.__bdSqliteDb;
  const old = new Date(Date.now() - 25 * 60 * 60 * 1000).toISOString();
  const insert = db.prepare(
    `INSERT INTO forum_attachments
       (id, author_id, thread_id, comment_id, storage_provider, storage_key,
        thumb_key, mime_type, size_bytes, width, height, thumb_width,
        thumb_height, sort_order, created_at)
     VALUES (?, 'cleanup-user', NULL, NULL, 'local', ?, ?, 'image/webp', 1, 1, 1, 1, 1, 0, ?)`,
  );
  for (let index = 0; index < 25; index += 1) {
    insert.run(
      `old-${index}`,
      `old-${index}-main.webp`,
      `old-${index}-thumb.webp`,
      old,
    );
  }
  insert.run("fresh-1", "fresh-1-main.webp", "fresh-1-thumb.webp", new Date().toISOString());
  const countStaged = () =>
    db
      .prepare("SELECT COUNT(*) AS c FROM forum_attachments WHERE author_id = 'cleanup-user'")
      .get().c;
  assert.equal(countStaged(), 26);

  await attachments.cleanupStagedAttachments();
  assert.equal(countStaged(), 6, "一次只清理 20 张过期图");
  await attachments.cleanupStagedAttachments();
  assert.equal(countStaged(), 1, "剩余过期图下一批清理");
  assert.equal(
    db.prepare("SELECT id FROM forum_attachments WHERE author_id = 'cleanup-user'").get().id,
    "fresh-1",
  );
});

legacyTest("评论编辑：改文字、保留/删除/新增图片、权限与校验", async () => {
  const sharp = require("sharp");
  const forum = loadTs("lib/forum.ts");
  const attachments = loadTs("lib/forum-attachments.ts");
  const png = await sharp({
    create: {
      width: 8,
      height: 8,
      channels: 3,
      background: { r: 90, g: 160, b: 60 },
    },
  })
    .png()
    .toBuffer();
  const asFile = (name) => new File([png], name, { type: "image/png" });
  const uploadDir = path.join(temp, "uploads", "forum");
  const user = { id: "edit-user", email: null, name: "球友", isGuest: true };
  const other = { id: "edit-other", email: null, name: "路人", isGuest: true };
  const meta = { ip: null, ipLocation: null };

  const thread = await forum.createThread(
    user.id,
    user.name,
    { title: "编辑测试", content: "正文" },
    meta,
  );
  const keep = await attachments.createUploadedAttachment(user, asFile("keep.png"));
  const drop = await attachments.createUploadedAttachment(user, asFile("drop.png"));
  const add = await attachments.createUploadedAttachment(user, asFile("add.png"));
  const comment = await forum.createComment(
    thread.id,
    user.id,
    user.name,
    { content: "原评论", parentId: null, attachmentIds: [keep.id, drop.id] },
    meta,
  );
  assert.deepEqual(comment.attachments.map((item) => item.id), [keep.id, drop.id]);

  await assert.rejects(
    forum.updateComment(comment.id, other.id, { content: "越权" }),
    /只有评论作者/,
  );
  await assert.rejects(
    forum.updateComment(comment.id, user.id, { content: "   " }),
    /内容和图片不能同时为空/,
  );
  await assert.rejects(
    forum.updateComment(comment.id, user.id, {
      content: "x",
      keepAttachmentIds: [add.id],
    }),
    /图片不属于这条评论/,
  );
  const otherImage = await attachments.createUploadedAttachment(other, asFile("other.png"));
  const filesBeforeEdit = (await fs.promises.readdir(uploadDir)).length;
  await assert.rejects(
    forum.updateComment(comment.id, user.id, {
      content: "x",
      keepAttachmentIds: [keep.id],
      attachmentIds: [otherImage.id],
    }),
    /图片不存在或已被使用/,
  );
  const unchanged = (await forum.listComments(thread.id))[0];
  assert.equal(unchanged.content, "原评论");
  assert.deepEqual(unchanged.attachments.map((item) => item.id), [keep.id, drop.id]);

  const updated = await forum.updateComment(comment.id, user.id, {
    content: "  改过的评论  ",
    keepAttachmentIds: [keep.id],
    attachmentIds: [add.id],
  });
  assert.equal(updated.content, "改过的评论");
  assert.deepEqual(updated.attachments.map((item) => item.id), [keep.id, add.id]);
  assert.equal(
    (await fs.promises.readdir(uploadDir)).length,
    filesBeforeEdit - 2,
    "被移除的图片文件同步删除",
  );

  const textOnly = await forum.updateComment(comment.id, user.id, {
    content: "再改一次",
    keepAttachmentIds: [keep.id, add.id],
  });
  assert.equal(textOnly.content, "再改一次");
  assert.deepEqual(textOnly.attachments.map((item) => item.id), [keep.id, add.id]);

  const imagesCleared = await forum.updateComment(comment.id, user.id, {
    content: "只留文字",
  });
  assert.deepEqual(imagesCleared.attachments, []);

  await attachments.deleteStagedAttachment(other.id, otherImage.id);
  await forum.deleteThread(thread.id, user.id);
});

legacyTest("帖子编辑：改标题正文、保留/删除/新增图片，作者权限与我的帖子列表", async () => {
  const sharp = require("sharp");
  const forum = loadTs("lib/forum.ts");
  const attachments = loadTs("lib/forum-attachments.ts");
  const png = await sharp({
    create: {
      width: 8,
      height: 8,
      channels: 3,
      background: { r: 30, g: 60, b: 200 },
    },
  })
    .png()
    .toBuffer();
  const asFile = (name) => new File([png], name, { type: "image/png" });
  const uploadDir = path.join(temp, "uploads", "forum");
  const user = { id: "thread-edit-user", email: null, name: "楼主", isGuest: true };
  const other = { id: "thread-edit-other", email: null, name: "路人", isGuest: true };
  const meta = { ip: null, ipLocation: null };

  const thread = await forum.createThread(
    user.id,
    user.name,
    { title: "旧标题", content: "旧正文" },
    meta,
  );
  const keep = await attachments.createUploadedAttachment(user, asFile("t-keep.png"));
  const drop = await attachments.createUploadedAttachment(user, asFile("t-drop.png"));
  const add = await attachments.createUploadedAttachment(user, asFile("t-add.png"));
  const withImages = await forum.updateThread(thread.id, user.id, {
    title: "旧标题",
    content: "旧正文",
    attachmentIds: [keep.id, drop.id],
  });
  assert.deepEqual(withImages.attachments.map((item) => item.id), [keep.id, drop.id]);
  const filesBefore = (await fs.promises.readdir(uploadDir)).length;

  await assert.rejects(
    forum.updateThread(thread.id, other.id, { title: "越权", content: "x" }),
    /只有发帖人/,
  );
  await assert.rejects(
    forum.updateThread(thread.id, user.id, { title: "   ", content: "x" }),
    /标题不能为空/,
  );
  await assert.rejects(
    forum.updateThread(thread.id, user.id, { title: "x", content: "" }),
    /内容和图片不能同时为空/,
  );
  await assert.rejects(
    forum.updateThread(thread.id, user.id, {
      title: "x",
      content: "y",
      keepAttachmentIds: [add.id],
    }),
    /图片不属于这个帖子/,
  );

  const updated = await forum.updateThread(thread.id, user.id, {
    title: "  新标题  ",
    content: "  新正文  ",
    keepAttachmentIds: [keep.id],
    attachmentIds: [add.id],
  });
  assert.equal(updated.title, "新标题");
  assert.equal(updated.content, "新正文");
  assert.deepEqual(updated.attachments.map((item) => item.id), [keep.id, add.id]);
  assert.ok(updated.updatedAt >= thread.updatedAt);
  assert.equal(
    (await fs.promises.readdir(uploadDir)).length,
    filesBefore - 2,
    "被移除的图片文件同步删除",
  );

  const newer = await forum.createThread(
    user.id,
    user.name,
    { title: "更新的帖子", content: "x" },
    meta,
  );
  const mine = await forum.listMyThreads(user.id);
  assert.deepEqual(mine.map((item) => item.id), [newer.id, thread.id]);
  assert.equal(mine[1].title, "新标题");
  assert.deepEqual(await forum.listMyThreads(other.id), []);

  const detail = await forum.getThread(thread.id);
  assert.equal(detail.title, "新标题");
  assert.deepEqual(detail.attachments.map((item) => item.id), [keep.id, add.id]);

  await forum.deleteThread(newer.id, user.id);
  await forum.deleteThread(thread.id, user.id);
});

legacyTest("约球帖：字段校验、列表展示、编辑名额和发起人权限", async () => {
  const forum = loadTs("lib/forum.ts");
  const meetups = loadTs("lib/meetups.ts");
  const owner = await storage.devCreateEmailUser("meetup-owner@example.com", "Testpass123!", "发起人");
  const participant = await storage.devCreateEmailUser("meetup-participant@example.com", "Testpass123!", "球友");
  const guest = await storage.devCreateGuestUser();
  const startAt = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
  const details = {
    startAt, venue: "市体育馆 3 号场", gameType: "doubles",
    skillLevel: "中级", spotsTotal: 2, feeNote: "AA 平摊场地费",
  };
  await assert.rejects(forum.createThread(owner.id, owner.name,
    { title: "坏约球", content: "", meetup: { ...details, spotsTotal: 0 } },
    { ip: null, ipLocation: null }), /招募人数/);
  const thread = await forum.createThread(owner.id, owner.name,
    { title: "周末约球", content: "", meetup: details },
    { ip: null, ipLocation: null });
  assert.equal(thread.meetup.venue, details.venue);
  assert.equal(thread.meetup.joinedCount, 0);
  assert.equal((await forum.getThread(thread.id)).meetup.gameType, "doubles");
  assert.equal((await forum.listThreads("周末约球"))[0].meetup.spotsTotal, 2);
  await assert.rejects(meetups.joinMeetup(thread.id, owner.id), /发起人无需报名/);
  await assert.rejects(meetups.joinMeetup(thread.id, guest.id), /游客不能参加约球/);
  await meetups.joinMeetup(thread.id, participant.id);
  await assert.rejects(forum.updateThread(thread.id, owner.id,
    { title: "改标题", content: "", meetup: { ...details, spotsTotal: 0 } }), /招募人数/);
  const updated = await forum.updateThread(thread.id, owner.id,
    { title: "改标题", content: "", meetup: { ...details, venue: "新场馆", spotsTotal: 1 } });
  assert.equal(updated.meetup.venue, "新场馆");
  assert.equal(updated.meetup.joinedCount, 1);
  await assert.rejects(meetups.closeMeetup(thread.id, guest.id), /只有发起人/);
  await forum.deleteThread(thread.id, owner.id);
  assert.equal(await meetups.getMeetupSummary(thread.id), null);
});

legacyTest("约球报名：最后一个名额不超卖，重复报名、退出和游客删除保持人数一致", async () => {
  const forum = loadTs("lib/forum.ts");
  const meetups = loadTs("lib/meetups.ts");
  const owner = await storage.devCreateEmailUser("race-owner@example.com", "Testpass123!", "发起人");
  const first = await storage.devCreateEmailUser("race-first@example.com", "Testpass123!", "甲");
  const second = await storage.devCreateEmailUser("race-second@example.com", "Testpass123!", "乙");
  const oldGuest = await storage.devCreateGuestUser();
  const startAt = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
  const thread = await forum.createThread(owner.id, owner.name,
    { title: "抢名额", content: "", meetup: {
      startAt, venue: "羽球馆", gameType: "singles", skillLevel: "不限",
      spotsTotal: 1, feeNote: "",
    } }, { ip: null, ipLocation: null });
  const results = await Promise.allSettled([
    meetups.joinMeetup(thread.id, first.id),
    meetups.joinMeetup(thread.id, second.id),
  ]);
  assert.equal(results.filter((result) => result.status === "fulfilled").length, 1);
  assert.equal((await meetups.getMeetupSummary(thread.id)).joinedCount, 1);
  const winner = results[0].status === "fulfilled" ? first : second;
  const loser = winner.id === first.id ? second : first;
  assert.equal((await meetups.joinMeetup(thread.id, winner.id)).joinedCount, 1);
  assert.equal(await meetups.hasMeetupSignup(thread.id, winner.id), true);
  assert.equal((await meetups.leaveMeetup(thread.id, winner.id)).joinedCount, 0);
  assert.equal((await meetups.joinMeetup(thread.id, loser.id)).joinedCount, 1);
  // 旧规则上线前遗留的游客报名；退出游客身份必须释放名额。
  await meetups.leaveMeetup(thread.id, loser.id);
  globalThis.__bdSqliteDb.prepare(
    "INSERT INTO meetup_signups (thread_id, user_id, joined_at) VALUES (?, ?, ?)",
  ).run(thread.id, oldGuest.id, new Date().toISOString());
  assert.equal((await meetups.getMeetupSummary(thread.id)).joinedCount, 1);
  await storage.devDeleteGuestUser(oldGuest.id);
  assert.equal((await meetups.getMeetupSummary(thread.id)).joinedCount, 0);
  await meetups.closeMeetup(thread.id, owner.id);
  await assert.rejects(meetups.joinMeetup(thread.id, winner.id), /约球已结束或名额已满/);
  await forum.deleteThread(thread.id, owner.id);
});

legacyTest("游客不能发起或参加约球，但仍可发布普通帖子", async () => {
  const forum = loadTs("lib/forum.ts");
  const meetups = loadTs("lib/meetups.ts");
  const guest = await storage.devCreateGuestUser();
  const owner = await storage.devCreateEmailUser("guest-guard-owner@example.com", "Testpass123!", "发起人");
  const details = {
    startAt: new Date(Date.now() + 86_400_000).toISOString(),
    venue: "球馆", gameType: "doubles", skillLevel: "不限", spotsTotal: 2, feeNote: "",
  };
  await assert.rejects(forum.createThread(guest.id, guest.name,
    { title: "游客约球", content: "", meetup: details },
    { ip: null, ipLocation: null }), /游客不能发布约球帖/);
  const regular = await forum.createThread(guest.id, guest.name,
    { title: "普通帖子", content: "可以发", meetup: null },
    { ip: null, ipLocation: null });
  assert.equal(regular.title, "普通帖子");
  const meetup = await forum.createThread(owner.id, owner.name,
    { title: "正式账号约球", content: "", meetup: details },
    { ip: null, ipLocation: null });
  await assert.rejects(meetups.joinMeetup(meetup.id, guest.id), /游客不能参加约球/);
});

test("约球未满不显示已开始，满员与到时分别显示正确状态", () => {
  const { meetupStatus } = loadTs("lib/meetup-status.ts");
  const now = Date.now();
  const base = { startAt: new Date(now + 60_000).toISOString(), joinedCount: 1, spotsTotal: 3, isClosed: false };
  assert.equal(meetupStatus(base, now), "招募中");
  assert.equal(meetupStatus({ ...base, joinedCount: 3 }, now), "已满员");
  assert.equal(meetupStatus({ ...base, startAt: new Date(now - 60_000).toISOString() }, now), "报名截止");
  assert.equal(meetupStatus({ ...base, joinedCount: 3, startAt: new Date(now - 60_000).toISOString() }, now), "已开始");
  assert.equal(meetupStatus({ ...base, isClosed: true }, now), "已关闭");
});

legacyTest("打球日历按月读取、一天一条、归属校验及游客退出清理", async () => {
  const calendar = loadTs("lib/play-calendar.ts");
  const guest = await storage.devCreateGuestUser();
  const other = await storage.devCreateGuestUser();
  assert.deepEqual(calendar.monthBounds("2028-12"), { start: "2028-12-01", end: "2029-01-01" });
  assert.throws(() => calendar.monthBounds("2028-13"), /月份格式/);
  assert.throws(() => calendar.normalizePlaySessionInput({ playedOn: "2028-02-30", durationMinutes: 60, mood: "good" }), /有效/);
  assert.throws(() => calendar.normalizePlaySessionInput({ playedOn: "2099-01-01", durationMinutes: 60, mood: "good" }), /今天或过去/);
  const input = { playedOn: "2024-03-12", durationMinutes: 90, mood: "great", note: "网前很顺" };
  const created = await calendar.createPlaySession(guest.id, input);
  assert.equal(created.note, input.note);
  assert.equal((await calendar.listPlaySessions(guest.id, "2024-03")).length, 1);
  assert.equal((await calendar.listPlaySessions(guest.id, "2024-04")).length, 0);
  assert.equal((await calendar.listPlaySessions(other.id, "2024-03")).length, 0);
  await assert.rejects(calendar.createPlaySession(guest.id, input), /已经记录过/);
  await assert.rejects(calendar.updatePlaySession(created.id, other.id, input), /不存在/);
  await assert.rejects(calendar.deletePlaySession(created.id, other.id), /不存在/);
  const changed = await calendar.updatePlaySession(created.id, guest.id, { ...input, durationMinutes: 120, mood: "tired" });
  assert.equal(changed.durationMinutes, 120);
  await storage.devDeleteGuestUser(guest.id);
  assert.equal(globalThis.__bdSqliteDb.prepare("SELECT COUNT(*) AS count FROM play_sessions WHERE owner_id = ?").get(guest.id).count, 0);
});

legacyTest("记分牌保存创建者昵称", async () => {
  const boards = loadTs("lib/boards.ts");
  const owner = await storage.devCreateGuestUser();
  const board = await boards.createBoard(owner.id, { name: "创建者测试" }, owner.name);
  assert.equal(board.creatorName, owner.name);
  const listed = await boards.listMyBoards(owner.id);
  assert.equal(listed[0].creatorName, owner.name);
});

legacyTest("记分牌服务端分页覆盖第 60 块之后的数据，页码越界自动收敛", async () => {
  const boards = loadTs("lib/boards.ts");
  const owner = await storage.devCreateGuestUser();
  for (let index = 0; index < 61; index += 1) {
    await boards.createBoard(owner.id, { name: `分页记分牌 ${index + 1}` }, owner.name);
  }
  const pages = [];
  for (let page = 1; page <= 6; page += 1) {
    pages.push(await boards.listMyBoardsPage(owner.id, page));
  }
  assert.deepEqual(pages.map((item) => item.boards.length), [12, 12, 12, 12, 12, 1]);
  assert.ok(pages.every((item) => item.total === 61 && item.totalPages === 6));
  assert.equal(new Set(pages.flatMap((item) => item.boards.map((board) => board.id))).size, 61);
  assert.equal((await boards.listMyBoardsPage(owner.id, 999)).page, 6);
  assert.equal((await boards.listMyBoardsPage(owner.id, 0)).page, 1);
});

legacyTest("评论超过 200 条后可翻至新楼层，楼层回复与总数保持完整", async () => {
  const forum = loadTs("lib/forum.ts");
  const thread = await forum.createThread(
    "pagination-author",
    "分页作者",
    { title: "评论分页测试", content: "正文" },
    { ip: null, ipLocation: null },
  );
  const db = globalThis.__bdSqliteDb;
  const insert = db.prepare(
    `INSERT INTO comments
     (id, thread_id, author_id, author_name, parent_id, content, like_count, liked_by, created_at)
     VALUES (?, ?, ?, ?, ?, ?, 0, '[]', ?)`,
  );
  for (let index = 1; index <= 205; index += 1) {
    const id = `pagination-root-${String(index).padStart(3, "0")}`;
    insert.run(id, thread.id, "pagination-author", "分页作者", null, `第 ${index} 楼`, new Date(1_700_000_000_000 + index * 1000).toISOString());
  }
  insert.run("pagination-reply-first", thread.id, "pagination-author", "分页作者", "pagination-root-001", "第一页回复", new Date(1_700_000_300_000).toISOString());
  insert.run("pagination-reply-last", thread.id, "pagination-author", "分页作者", "pagination-root-205", "末页回复", new Date(1_700_000_301_000).toISOString());

  const first = await forum.listCommentsPage(thread.id, 1);
  const last = await forum.listCommentsPage(thread.id, 11);
  assert.equal(first.total, 207);
  assert.equal(first.totalRoots, 205);
  assert.equal(first.totalPages, 11);
  assert.equal(first.comments.filter((comment) => !comment.parentId).length, 20);
  assert.ok(first.comments.some((comment) => comment.id === "pagination-reply-first"));
  assert.equal(last.comments.filter((comment) => !comment.parentId).length, 5);
  assert.ok(last.comments.some((comment) => comment.id === "pagination-root-205"));
  assert.ok(last.comments.some((comment) => comment.id === "pagination-reply-last"));
  assert.equal((await forum.listComments(thread.id)).length, 207);
  assert.equal((await forum.listCommentsPage(thread.id, 999)).page, 11);
});

legacyTest("Supabase 按页查询能读到第 60 块记分牌及第 200 条之后的评论", async () => {
  const boardRows = Array.from({ length: 61 }, (_, index) => ({
    id: `board-${String(index + 1).padStart(3, "0")}`,
    owner_id: "page-owner",
    name: `球局 ${index + 1}`,
    player_a: "甲",
    player_b: "乙",
    target_score: 21,
    best_of: 3,
    first_server: "A",
    require_confirm: false,
    archived_at: null,
    events: [],
    created_at: new Date(1_700_000_000_000 + index * 1000).toISOString(),
    updated_at: new Date(1_700_000_000_000 + index * 1000).toISOString(),
  }));
  const commentRows = Array.from({ length: 205 }, (_, index) => ({
    id: `comment-${String(index + 1).padStart(3, "0")}`,
    thread_id: "page-thread",
    author_id: "page-author",
    author_name: "作者",
    parent_id: null,
    content: `第 ${index + 1} 楼`,
    like_count: 0,
    liked_by: [],
    created_at: new Date(1_700_000_000_000 + index * 1000).toISOString(),
  }));
  commentRows.push({
    ...commentRows[204],
    id: "comment-reply",
    parent_id: "comment-205",
    content: "末页回复",
    created_at: new Date(1_700_000_300_000).toISOString(),
  });
  const tables = { boards: boardRows, comments: commentRows, forum_attachments: [] };
  const supabase = {
    from(table) {
      const predicates = [];
      const orders = [];
      const result = () => {
        const rows = (tables[table] ?? []).filter((row) => predicates.every((test) => test(row)));
        for (let index = orders.length - 1; index >= 0; index -= 1) {
          const [field, ascending] = orders[index];
          rows.sort((a, b) => String(a[field]).localeCompare(String(b[field])) * (ascending ? 1 : -1));
        }
        return rows;
      };
      const query = {
        select() { return this; },
        eq(field, value) { predicates.push((row) => row[field] === value); return this; },
        is(field, value) { predicates.push((row) => row[field] === value); return this; },
        in(field, values) { predicates.push((row) => values.includes(row[field])); return this; },
        order(field, options) { orders.push([field, options.ascending]); return this; },
        range(start, end) { return Promise.resolve({ data: result().slice(start, end + 1), error: null }); },
        then(resolve, reject) { return Promise.resolve({ count: result().length, error: null }).then(resolve, reject); },
      };
      return query;
    },
  };
  const driver = createLoader({
    "@/lib/supabase/server": { getSupabaseServer: async () => supabase },
  })("lib/drivers/supabase.ts");
  const boardPage = await driver.sbListBoardsPage("page-owner", 6, 12);
  assert.equal(boardPage.total, 61);
  assert.equal(boardPage.boards.length, 1);
  assert.equal(boardPage.boards[0].id, "board-001");
  const commentPage = await driver.sbListCommentsPage("page-thread", 11, 20);
  assert.equal(commentPage.total, 206);
  assert.equal(commentPage.totalRoots, 205);
  assert.equal(commentPage.comments.length, 6);
  assert.ok(commentPage.comments.some((comment) => comment.id === "comment-205"));
  assert.ok(commentPage.comments.some((comment) => comment.id === "comment-reply"));
  assert.equal((await driver.sbListComments("page-thread")).length, 206);
});

test("图片移除操作拥有 44 像素触控区域", () => {
  const source = fs.readFileSync(path.join(__dirname, "..", "components", "image-uploader.tsx"), "utf8");
  assert.match(source, /aria-label="移除图片"[\s\S]*?className="[^"]*\bh-11 w-11\b/);
});

legacyTest("超级管理员可删除他人帖子和评论，普通用户仍受限", async () => {
  const forum = loadTs("lib/forum.ts");
  const { isAdminEmail } = loadTs("lib/admin.ts");
  assert.equal(isAdminEmail("boss@example.com"), true);
  assert.equal(isAdminEmail("  SEC@example.com  "), true);
  assert.equal(isAdminEmail("other@example.com"), false);
  assert.equal(isAdminEmail(""), false);
  assert.equal(isAdminEmail(null), false);

  const meta = { ip: null, ipLocation: null };
  const author = { id: "admin-author", name: "作者" };
  const commenter = { id: "admin-commenter", name: "评论者" };
  const thread = await forum.createThread(
    author.id,
    author.name,
    { title: "管理员测试帖", content: "正文" },
    meta,
  );
  const comment = await forum.createComment(
    thread.id,
    commenter.id,
    commenter.name,
    { content: "评论", parentId: null },
    meta,
  );

  await assert.rejects(
    forum.deleteComment(comment.id, author.id),
    /评论作者或管理员/,
  );
  await assert.rejects(
    forum.deleteThread(thread.id, commenter.id),
    /发帖人或管理员/,
  );

  await forum.deleteComment(comment.id, "admin-id", true);
  assert.equal((await forum.listComments(thread.id)).length, 0);
  await forum.createComment(
    thread.id,
    commenter.id,
    commenter.name,
    { content: "第二条", parentId: null },
    meta,
  );
  await forum.deleteThread(thread.id, "admin-id", true);
  assert.equal(await forum.getThread(thread.id), null);
});

legacyTest("后台按邮箱授权/移除管理员，内置管理员不可移除", async () => {
  const { grantAdmin, listAdmins, revokeAdmin } = loadTs("lib/admin-store.ts");
  const member = await storage.devCreateEmailUser(
    "delegate@example.com",
    "delegate-password",
    "受托人",
  );
  const before = await listAdmins();
  assert.ok(before.every((entry) => entry.source === "env"));

  await grantAdmin("  Delegate@Example.com ");
  const granted = (await listAdmins()).find(
    (entry) => entry.email === "delegate@example.com",
  );
  assert.equal(granted.source, "granted");
  assert.equal(granted.name, "受托人");
  assert.equal((await storage.devGetUser(member.id)).isAdmin, true);
  await assert.rejects(
    grantAdmin("delegate@example.com"),
    /已经是管理员/,
  );
  await assert.rejects(grantAdmin("nobody@example.com"), /还没有注册/);
  await assert.rejects(revokeAdmin("boss@example.com"), /内置管理员/);

  await revokeAdmin("delegate@example.com");
  assert.equal((await storage.devGetUser(member.id)).isAdmin, false);
  assert.ok(
    !(await listAdmins()).some(
      (entry) => entry.email === "delegate@example.com",
    ),
  );
});

test("打球日历按客户端本地今天校验，伪造 today 也不能写入未来", () => {
  const calendar = loadTs("lib/play-calendar.ts");
  const base = { durationMinutes: 60, mood: "good" };
  const utcToday = new Date().toISOString().slice(0, 10);
  const utcTomorrow = new Date(Date.now() + 86_400_000).toISOString().slice(0, 10);
  // 负时区用户的本地今天是 UTC 今天（或昨天），UTC 明天属于未来，必须拒绝。
  assert.throws(
    () => calendar.normalizePlaySessionInput({ ...base, playedOn: utcTomorrow, today: utcToday }),
    /今天或过去/,
  );
  // 东八区凌晨的本地今天正好是 UTC 明天，不能被误拦。
  assert.equal(
    calendar.normalizePlaySessionInput({ ...base, playedOn: utcTomorrow, today: utcTomorrow }).playedOn,
    utcTomorrow,
  );
  // 伪造一个很远的 today 也无法突破 UTC 明天的硬上限。
  assert.throws(
    () => calendar.normalizePlaySessionInput({ ...base, playedOn: "2099-01-01", today: "2099-01-01" }),
    /今天或过去/,
  );
  // 未带 today 的旧调用仍兼容边界容差。
  assert.equal(
    calendar.normalizePlaySessionInput({ ...base, playedOn: utcTomorrow }).playedOn,
    utcTomorrow,
  );
});

legacyTest("已删除的记分牌不能撤回，恢复后可正常撤回", async () => {
  const user = await storage.devCreateGuestUser();
  const board = await boards.createBoard(user.id, { targetScore: 21 });
  await boards.appendEvent(board.id, user.id, { type: "point", player: "A", at: new Date().toISOString() });
  await boards.archiveBoard(board.id, user.id);
  await assert.rejects(boards.undoLastEvent(board.id, user.id), { code: "ARCHIVED" });
  assert.equal((await boards.getBoardRecord(board.id)).events.length, 1);
  await boards.restoreBoard(board.id, user.id);
  assert.equal(deriveState(await boards.undoLastEvent(board.id, user.id)).eventCount, 0);
});

legacyTest("附件引用收集失败时中止删除，避免帖子消失但图片成孤儿", async () => {
  const realStore = loadTs("lib/dev-store.ts");
  const brokenStore = {
    ...realStore,
    devCollectThreadAttachmentRefs: async () => { throw new Error("mock collect failed"); },
    devCollectCommentAttachmentRefs: async () => { throw new Error("mock collect failed"); },
  };
  const forum = createLoader({ "@/lib/dev-store": brokenStore })("lib/forum.ts");
  const user = await realStore.devCreateGuestUser();
  const meta = { ip: null, ipLocation: null };
  const thread = await forum.createThread(user.id, "球友", { title: "约球", content: "今晚七点" }, meta);
  await assert.rejects(forum.deleteThread(thread.id, user.id), /mock collect failed/);
  assert.ok(await forum.getThread(thread.id), "删除失败后帖子必须还在");
});

legacyTest("评论增强：点赞切换、回复对象、编辑标记与三种排序", async () => {
  const forum = loadTs("lib/forum.ts");
  const meta = { ip: null, ipLocation: null };
  const thread = await forum.createThread(
    "enh-owner", "楼主", { title: "评论增强", content: "正文" }, meta,
  );
  const root = await forum.createComment(
    thread.id, "enh-owner", "楼主", { content: "第一楼", parentId: null }, meta,
  );
  const reply = await forum.createComment(
    thread.id, "enh-b", "乙", { content: "回复第一楼", parentId: root.id }, meta,
  );
  assert.equal(reply.replyToId, root.id);
  assert.equal(reply.replyToAuthorName, "楼主");
  const nested = await forum.createComment(
    thread.id, "enh-c", "丙", { content: "回复乙", parentId: reply.id }, meta,
  );
  assert.equal(nested.parentId, root.id, "回复子楼仍挂在顶层评论下");
  assert.equal(nested.replyToId, reply.id);
  assert.equal(nested.replyToAuthorName, "乙", "要记住真正被回复的人");

  const liked = await forum.toggleCommentLike(thread.id, root.id, "enh-b");
  assert.equal(liked.likeCount, 1);
  assert.deepEqual(liked.likedBy, ["enh-b"]);
  const unliked = await forum.toggleCommentLike(thread.id, root.id, "enh-b");
  assert.equal(unliked.likeCount, 0);
  assert.deepEqual(unliked.likedBy, [], "再次点击应取消点赞");
  await forum.toggleCommentLike(thread.id, root.id, "enh-b");
  await forum.toggleCommentLike(thread.id, root.id, "enh-c");
  assert.equal((await forum.listComments(thread.id))[0].likeCount, 2);
  await assert.rejects(
    forum.toggleCommentLike("missing-thread", root.id, "enh-b"),
    { code: "NOT_FOUND" },
  );

  const second = await forum.createComment(
    thread.id, "enh-d", "丁", { content: "第二楼", parentId: null }, meta,
  );
  // 固定主楼时间，避免同一毫秒内创建造成排序不稳定。
  const db = storage.getDb();
  db.prepare("UPDATE comments SET created_at = ? WHERE id = ?")
    .run("2026-01-01T00:00:00.000Z", root.id);
  db.prepare("UPDATE comments SET created_at = ? WHERE id = ?")
    .run("2026-01-02T00:00:00.000Z", second.id);
  const rootsOf = (items) => items.filter((item) => !item.parentId).map((item) => item.id);
  const oldest = await forum.listCommentsPage(thread.id, 1, "oldest");
  assert.deepEqual(rootsOf(oldest.comments), [root.id, second.id]);
  const newest = await forum.listCommentsPage(thread.id, 1, "newest");
  assert.deepEqual(rootsOf(newest.comments), [second.id, root.id]);
  const hot = await forum.listCommentsPage(thread.id, 1, "hot");
  assert.deepEqual(rootsOf(hot.comments), [root.id, second.id], "高赞主楼排前面");
  assert.equal(hot.comments.length, 4, "排序不影响子楼随主楼一起返回");

  const edited = await forum.updateComment(root.id, "enh-owner", {
    content: "第一楼（改）",
  });
  assert.ok(edited.editedAt, "编辑后应写入 editedAt");
  assert.ok(
    (await forum.listComments(thread.id)).find((item) => item.id === root.id).editedAt,
  );
  await forum.deleteThread(thread.id, "enh-owner");
});

legacyTest("评论举报、敏感词与发布限流", async () => {
  const forum = loadTs("lib/forum.ts");
  const moderation = loadTs("lib/forum-moderation.ts");
  const meta = { ip: null, ipLocation: null };
  const thread = await forum.createThread(
    "mod-owner", "楼主", { title: "治理测试", content: "正文" }, meta,
  );
  const comment = await forum.createComment(
    thread.id, "mod-owner", "楼主", { content: "正常评论", parentId: null }, meta,
  );
  await assert.rejects(
    forum.createComment(thread.id, "mod-b", "乙", {
      content: "刷单兼职，日入过万", parentId: null,
    }, meta),
    /不合适的词语/,
  );
  await assert.rejects(
    forum.createComment(thread.id, "mod-b", "乙", {
      content: "刷 单 兼 职", parentId: null,
    }, meta),
    /不合适的词语/,
    "加空格也应被拦截",
  );
  await assert.rejects(
    forum.createCommentReport(thread.id, comment.id, "mod-b", "乙", {
      reason: "nope",
    }),
    { code: "BAD_REQUEST" },
  );
  await forum.createCommentReport(thread.id, comment.id, "mod-b", "乙", {
    reason: "spam", detail: "重复发广告",
  });
  await forum.createCommentReport(thread.id, comment.id, "mod-b", "乙", {
    reason: "abuse", detail: "再报一次",
  });
  const mine = async () =>
    (await forum.listCommentReports()).filter((item) => item.commentId === comment.id);
  let reports = await mine();
  assert.equal(reports.length, 1, "同一用户对同一评论只保留一条举报");
  assert.equal(reports[0].reason, "spam");
  assert.equal(reports[0].commentExists, true);
  assert.equal(reports[0].commentContent, "正常评论");
  assert.equal(reports[0].status, "pending");

  await forum.handleCommentReport(reports[0].id, "admin-id", "resolved");
  await assert.rejects(
    forum.handleCommentReport(reports[0].id, "admin-id", "dismissed"),
    { code: "CONFLICT" },
  );
  reports = await mine();
  assert.equal(reports[0].status, "resolved");
  assert.ok(reports[0].handledAt);
  assert.equal(reports[0].handledBy, "admin-id");
  await forum.deleteComment(comment.id, "mod-owner");
  assert.equal(
    (await mine())[0].commentExists,
    false,
    "评论被删后仍保留举报处理记录",
  );

  for (let index = 0; index < 8; index += 1) {
    moderation.assertCommentRate("rate-user");
  }
  assert.throws(() => moderation.assertCommentRate("rate-user"), {
    code: "CONFLICT",
  });
  moderation.assertCommentRate("another-user");
  await forum.deleteThread(thread.id, "mod-owner");
});

test("球场录像支持首段、后缀、末尾截断和非法区间", async () => {
  const { saveVisionClip, readVisionClip, clipRange } = loadTs("lib/vision-storage.ts");
  const key = "12345678-abcd-1234-abcd-123456789abc.mp4";
  const data = Buffer.from("0123456789");
  await saveVisionClip(key, data, "video/mp4");
  for (const [range, expected] of [[null,"0123456789"], ["bytes=0-1","01"], ["bytes=-3","789"],
    ["bytes=3-5","345"], ["bytes=6-","6789"], ["bytes=8-100","89"]]) {
    const result = await readVisionClip(key, range);
    assert.equal(result.size, 10);
    assert.equal(Buffer.from(result.data).toString(), expected);
  }
  for (const range of ["bytes=-", "bytes=-0", "bytes=10-", "bytes=5-1", "bytes=0-1,3-4"]) {
    assert.equal(clipRange(range, 10), null);
  }
});

test("球场复核重复提交只记一分，仍可撤销", async () => {
  let record = {id:"match", ownerId:"creator", name:"单打", playerA:"甲", playerB:"乙", firstServer:"A",
    bestOf:3, targetScore:21, events:[], updatedAt:"v1"};
  const local = createLoader({ "@/lib/mysql-store": {
    devGetBoard: async () => record,
    devSetEvents: async (id, owner, events, expected) => {
      if (expected !== record.updatedAt) return null;
      return record = {...record, events, updatedAt: record.updatedAt + "+"};
    }
  }})("lib/boards.ts");
  const point = {type:"point", player:"B", visionReviewId:"review-1", at:new Date().toISOString()};
  await Promise.all([local.appendEvent("match","creator",point), local.appendEvent("match","creator",point)]);
  assert.equal(deriveState(record).scoreB, 1);
  assert.equal(deriveState(await local.undoLastEvent("match","creator")).scoreB, 0);
});

test("球场多机位只渲染一个播放器，优先播放最近片段", () => {
  const { renderToStaticMarkup } = require("react-dom/server");
  const { ReplayPlayer } = loadTs("components/replay-player.tsx");
  const clips = ["左场","右场"].flatMap(cameraName => [1,0].map(part => ({
    cameraName, cameraId:cameraName, id:cameraName+part, part,
  })));
  const html = renderToStaticMarkup(require("react").createElement(ReplayPlayer, {base:"/vision", clips}));
  assert.equal((html.match(/<video/g) || []).length, 1);
  assert.match(html, /clips\/左场0/);
  assert.match(html, /右场/);
  assert.match(html, /0.25/);
});
