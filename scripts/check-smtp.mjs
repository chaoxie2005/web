#!/usr/bin/env node
/**
 * 邮件配置自检（在部署服务器上执行）。
 *
 *   npm run mail:check                       # 测 DNS / 出站端口 / SMTP 登录
 *   npm run mail:check -- --to=you@qq.com   # 额外真发一封测试邮件
 *
 * 依次回答：配置填了吗 → 外网出得去吗 → 哪个 SMTP 端口通 → 授权码对吗。
 */
import fs from "node:fs";
import net from "node:net";
import dns from "node:dns";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const line = "─".repeat(60);

function loadEnvFiles() {
  const fromFiles = {};
  for (const name of [".env", ".env.local"]) {
    const file = path.join(root, name);
    if (!fs.existsSync(file)) continue;
    for (const raw of fs.readFileSync(file, "utf8").split(/\r?\n/)) {
      const text = raw.trim();
      if (!text || text.startsWith("#")) continue;
      const eq = text.indexOf("=");
      if (eq < 0) continue;
      let value = text.slice(eq + 1).trim();
      if (
        (value.startsWith('"') && value.endsWith('"')) ||
        (value.startsWith("'") && value.endsWith("'"))
      ) {
        value = value.slice(1, -1);
      }
      fromFiles[text.slice(0, eq).trim()] = value;
    }
  }
  for (const [key, value] of Object.entries(fromFiles)) {
    if (process.env[key] === undefined) process.env[key] = value;
  }
}

function mask(value) {
  return value.length <= 4 ? "****" : `${value.slice(0, 2)}****${value.slice(-2)}`;
}

/** 代理地址里可能带账号密码，只显示协议和 host:port */
function maskProxy(value) {
  try {
    const url = new URL(value);
    return `${url.protocol}//${url.hostname}${url.port ? `:${url.port}` : ""}`;
  } catch {
    return value.split("@").pop() || value;
  }
}

function tcpProbe(host, port, timeoutMs = 6000, family) {
  return new Promise((resolve) => {
    let done = false;
    const socket = family
      ? net.connect({ host, port, family })
      : net.connect({ host, port });
    const finish = (ok, code, message) => {
      if (done) return;
      done = true;
      socket.destroy();
      resolve({ ok, code, message });
    };
    socket.setTimeout(timeoutMs);
    socket.once("connect", () => finish(true, "", "通"));
    socket.once("timeout", () =>
      finish(false, "ETIMEDOUT", "超时（多半被静默丢包）"),
    );
    socket.once("error", (error) =>
      finish(false, error.code || "ERROR", error.message),
    );
  });
}

async function loadNodemailer() {
  try {
    const mod = await import("nodemailer");
    return mod.default ?? mod;
  } catch (error) {
    if (error?.code === "ERR_MODULE_NOT_FOUND") {
      throw new Error("找不到 nodemailer，请先在项目根目录执行 npm install（或 npm ci）");
    }
    throw error;
  }
}

function brief(error) {
  const code = error?.code ?? "";
  const message = error instanceof Error ? error.message : String(error);
  return `${code ? `[${code}] ` : ""}${message}`.replace(/\s+/g, " ").slice(0, 240);
}

async function suggestBlocked(proxy, host, port) {
  const v4 = await tcpProbe(host, port, 6000, 4);
  const v6 = await tcpProbe(host, port, 6000, 6);
  console.error("");
  console.error(
    `  IPv4 / IPv6 对比（${host}:${port}）：IPv4 ${v4.ok ? "通" : v4.code} | IPv6 ${v6.ok ? "通" : v6.code}`,
  );
  if (v4.ok && !v6.ok) {
    console.error("");
    console.error("★ 找到原因了：IPv4 能通、IPv6 被拒，而 Node 优先连了 IPv6（smtp.qq.com 有 AAAA 记录）。");
    console.error("  在 .env.local 加 SMTP_FORCE_IPV4=1 → sudo bash deploy.sh restart → 再跑 npm run mail:check。");
    console.error("  这样不用换邮件服务，也不用建临时账号。");
    return;
  }
  console.error("");
  console.error("✗ 出站 SMTP 端口全部不可用，验证码一定发不出去。按顺序试：");
  if (proxy) {
    console.error(`  0) 检测到代理 ${maskProxy(proxy)}。若沙箱规定所有外网流量必须走代理，`);
    console.error("     可在 .env.local 设置 SMTP_PROXY=该代理地址（nodemailer 会用 HTTP CONNECT 建隧道），");
    console.error("     然后 sudo bash deploy.sh restart 并重新自检。");
  }
  console.error("  1) 联系服务商确认是否放行出站 465 / 587；很多沙箱只放行 80/443。");
  console.error("  2) 放行不了就改走 HTTPS 的邮件 API（腾讯云 SES / Resend 等），需要改 lib/mailer.ts。");
  console.error("  3) 只是想先把账号建起来用：npm run admin:create -- --email=你的邮箱@qq.com");
  console.error("     该命令直接写 MySQL 建管理员，不需要邮件。");
  console.error("  4) 浏览器能打开网页 ≠ 服务器能连 465/587：一个是入站 HTTPS，一个是出站 SMTP。");
}

function explainApiError(status, body) {
  const detail = body.replace(/\s+/g, " ").slice(0, 220) || "（无响应体）";
  if (status === 401 || status === 403)
    return `API Key 无效或权限不足：${detail}。Brevo 要用 v3 API Key（不是 SMTP key）；复制时别带空格。`;
  if (status === 400 || status === 422)
    return `发件人或参数被拒：${detail}。Brevo 的 MAIL_FROM 邮箱必须先在 Senders 里点过验证链接；Resend 的 onboarding@resend.dev 只能发给注册邮箱。`;
  if (status === 429)
    return `触发限流 / 当日额度用尽：${detail}。Brevo 免费 300 封/天，Resend 免费 100 封/天。`;
  return `HTTP ${status}：${detail}`;
}

/** 配置了 MAIL_API_KEY 时，自检改测 HTTPS 邮件 API（只放行 443 的环境走这条）。 */
async function checkHttpMode(to) {
  const rawProvider = (process.env.MAIL_PROVIDER || "resend").trim().toLowerCase();
  const provider =
    rawProvider === "brevo" || rawProvider === "generic" ? rawProvider : "resend";
  const defaults = {
    brevo: "https://api.brevo.com/v3/smtp/email",
    resend: "https://api.resend.com/emails",
    generic: "",
  };
  const url = process.env.MAIL_API_URL?.trim() || defaults[provider];
  const key = process.env.MAIL_API_KEY?.trim() || "";
  const fromRaw =
    process.env.MAIL_FROM?.trim() ||
    (provider === "resend" ? "羽球局 <onboarding@resend.dev>" : "");

  console.log("邮件 API 自检（HTTPS 通道）");
  console.log(line);
  console.log(`  服务商  : ${provider}`);
  console.log(`  接口    : ${url || "未填 MAIL_API_URL"}`);
  console.log(`  发件人  : ${fromRaw || "未填 MAIL_FROM"}`);
  console.log(`  API Key : ${key ? `已填（${mask(key)}）` : "未填写"}`);
  console.log(line);

  if (!url || !fromRaw) {
    console.error("✗ 配置不完整：generic 必须填 MAIL_API_URL；brevo 必须填 MAIL_FROM（后台已验证的 sender）");
    process.exitCode = 1;
    return;
  }

  const target = new URL(url);
  const port = Number(target.port) || (target.protocol === "https:" ? 443 : 80);
  process.stdout.write(`[1/2] 出站 TCP ${target.hostname}:${port} ... `);
  const probe = await tcpProbe(target.hostname, port);
  console.log(probe.ok ? "通" : `不通（${probe.code}）`);
  if (!probe.ok) {
    console.error(`✗ 连不上 ${target.hostname}:${port}。本环境实测 443 是通的，检查 MAIL_API_URL 是否写错。`);
    process.exitCode = 1;
    return;
  }

  if (!to) {
    console.log("[2/2] 跳过实际发信（加 --to=收件邮箱 可真发一封测试邮件）");
    console.log("");
    console.log("✓ 通道可达。网页点「发送验证码」就是走这里；出错时看 bash deploy.sh logs");
    return;
  }

  const subject = "【羽球局】发信通道自检";
  const text = "这封邮件用于验证服务器上的 HTTPS 发信通道，收到即表示验证码可以正常发送。";
  let headers;
  let body;
  if (provider === "brevo") {
    const matched = fromRaw.match(/^\s*(.*?)\s*<([^>]+)>\s*$/);
    headers = { "Content-Type": "application/json", "api-key": key, accept: "application/json" };
    body = {
      sender: {
        name: matched?.[1]?.trim() || "羽球局",
        email: (matched?.[2] || fromRaw).trim(),
      },
      to: [{ email: to }],
      subject,
      textContent: text,
    };
  } else {
    headers = { "Content-Type": "application/json", Authorization: `Bearer ${key}` };
    body = { from: fromRaw, to: [to], subject, text };
  }

  process.stdout.write(`[2/2] 发送测试邮件到 ${to} ... `);
  try {
    const response = await fetch(url, {
      method: "POST",
      headers,
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(10_000),
    });
    const responseText = await response.text().catch(() => "");
    if (!response.ok) {
      console.log(`失败（HTTP ${response.status}）`);
      console.error("  " + explainApiError(response.status, responseText));
      process.exitCode = 1;
      return;
    }
    console.log("已发出，请查收（含垃圾箱）");
  } catch (error) {
    console.log(`失败（${brief(error)}）`);
    console.error("  HTTPS 出站异常，检查服务器 443 是否放行、MAIL_API_URL 是否正确。");
    process.exitCode = 1;
  }
}

async function main() {
  loadEnvFiles();
  if (process.env.MAIL_API_KEY?.trim()) {
    return checkHttpMode(
      process.argv.find((item) => item.startsWith("--to="))?.slice(5),
    );
  }
  if (process.env.SMTP_FORCE_IPV4 === "1" || process.env.SMTP_FORCE_IPV4 === "true") {
    dns.setDefaultResultOrder("ipv4first");
  }
  const host = process.env.SMTP_HOST || "smtp.qq.com";
  const configuredPort = Number(process.env.SMTP_PORT || 465);
  const user = process.env.SMTP_USER || "2104711366@qq.com";
  const pass = process.env.SMTP_PASS || "";
  const from = process.env.SMTP_FROM || `羽球局 <${user}>`;
  const to = process.argv.find((item) => item.startsWith("--to="))?.slice(5);
  const proxy =
    process.env.SMTP_PROXY ||
    process.env.HTTPS_PROXY ||
    process.env.https_proxy ||
    process.env.HTTP_PROXY ||
    process.env.http_proxy ||
    "";

  console.log("SMTP 配置自检");
  console.log(line);
  console.log(`  服务器   : ${host}:${configuredPort}`);
  console.log(`  登录账号 : ${user}`);
  console.log(`  发件人   : ${from}`);
  console.log(`  授权码   : ${pass ? `已填（${mask(pass)}）` : "未填写"}`);
  try {
    const addresses = await dns.promises.lookup(host, { all: true });
    console.log(`  DNS      : ${addresses.map((a) => `IPv${a.family} ${a.address}`).join(" , ") || "解析不到"}`);
  } catch (error) {
    console.log(`  DNS      : 解析失败 ${brief(error)}`);
  }
  console.log(`  代理变量 : ${proxy ? maskProxy(proxy) : "（无）"}`);
  console.log(line);

  if (!pass) {
    console.error("✗ SMTP_PASS 为空。请编辑 .env.local 填入 QQ 邮箱 16 位授权码，改完必须 sudo bash deploy.sh restart");
    process.exitCode = 1;
    return;
  }

  process.stdout.write("[1/4] 出站基线 qq.com:443 ... ");
  const baseline = await tcpProbe("qq.com", 443);
  console.log(baseline.ok ? "通" : `不通（${baseline.code}）`);

  console.log("[2/4] SMTP 端口探测（465 / 587 / 25）");
  const candidates = [...new Set([configuredPort, 465, 587, 25])];
  const results = [];
  for (const port of candidates) {
    const probe = await tcpProbe(host, port);
    results.push({ port, ...probe });
    console.log(`  ${String(port).padEnd(4)} : ${probe.ok ? "通" : `${probe.code}（${probe.message}）`}`);
  }
  const openPorts = results.filter((item) => item.ok).map((item) => item.port);

  if (openPorts.length === 0) {
    console.log("");
    await suggestBlocked(proxy, host, configuredPort);
    process.exitCode = 1;
    return;
  }

  const effectivePort = openPorts.includes(configuredPort) ? configuredPort : openPorts[0];
  if (effectivePort !== configuredPort) {
    console.log("");
    console.log(`  ⚠ 当前配的是 ${configuredPort}（不通），但 ${effectivePort} 是通的。`);
    console.log(`    把 .env.local 改成 SMTP_PORT=${effectivePort} 并 sudo bash deploy.sh restart 即可。`);
  }
  if (!baseline.ok) {
    console.log("  ⚠ 443 基线也不通：外网可能必须走代理，可尝试设置 SMTP_PROXY。");
  }

  const nodemailer = await loadNodemailer();
  const transportOptions = {
    host,
    port: effectivePort,
    secure: effectivePort === 465,
    auth: { user, pass },
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 12_000,
  };
  if (process.env.SMTP_PROXY) {
    transportOptions.proxy = process.env.SMTP_PROXY;
    console.log(`  使用 SMTP_PROXY=${maskProxy(process.env.SMTP_PROXY)} 建隧道`);
  }
  const transporter = nodemailer.createTransport(transportOptions);

  try {
    process.stdout.write(`[3/4] 测试 ${host}:${effectivePort} SMTP 登录 ... `);
    await transporter.verify();
    console.log("成功");
  } catch (error) {
    console.log(`失败（${brief(error)}）`);
    console.error("");
    console.error("✗ 端口通但登录被拒，几乎都是授权码问题：");
    console.error("  1) QQ 邮箱 → 设置 → 账户 → 开启「POP3/SMTP 服务」，重新生成 16 位授权码；");
    console.error("  2) 授权码不是 QQ 登录密码；SMTP_USER 必须和生成授权码的邮箱一致；");
    console.error("  3) 改完 .env.local 后 sudo bash deploy.sh restart 再测。");
    process.exitCode = 1;
    return;
  }

  if (!to) {
    console.log("[4/4] 跳过实际发信（加 --to=收件邮箱 可真发一封测试邮件）");
    console.log("");
    console.log("✓ 配置正常。若网页仍提示发送失败，看服务端日志：bash deploy.sh logs");
  } else {
    process.stdout.write(`[4/4] 发送测试邮件到 ${to} ... `);
    try {
      await transporter.sendMail({
        from,
        to,
        subject: "【羽球局】SMTP 自检",
        text: "这封邮件用于验证服务器上的邮件配置，收到即表示验证码可以正常发送。",
      });
      console.log("已发出，请查收（含垃圾箱）");
    } catch (error) {
      console.log(`失败（${brief(error)}）`);
      console.error("  常见原因：SMTP_FROM 里的邮箱地址与 SMTP_USER 不一致。");
      process.exitCode = 1;
    }
  }

  transporter.close();
}

main().catch((error) => {
  console.error("自检脚本异常：", brief(error));
  process.exitCode = 1;
});
