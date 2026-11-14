#!/usr/bin/env node
/**
 * 邮件配置自检（在部署服务器上执行）。
 *
 *   npm run mail:check                       # 测出站端口 + SMTP 登录
 *   npm run mail:check -- --to=you@qq.com   # 额外真发一封测试邮件
 *
 * 依次回答三个问题：配置填了吗 → 出站端口通吗 → 授权码对吗。
 */
import fs from "node:fs";
import net from "node:net";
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

function tcpProbe(host, port, timeoutMs = 8000) {
  return new Promise((resolve) => {
    let done = false;
    const socket = net.connect({ host, port });
    const finish = (ok, code, message) => {
      if (done) return;
      done = true;
      socket.destroy();
      resolve({ ok, code, message });
    };
    socket.setTimeout(timeoutMs);
    socket.once("connect", () => finish(true, "", "TCP 连接成功"));
    socket.once("timeout", () =>
      finish(false, "ETIMEDOUT", `${timeoutMs / 1000}s 内无响应（端口多半被防火墙丢弃）`),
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
  const raw = error;
  const code = raw?.code ?? "";
  const message = error instanceof Error ? error.message : String(error);
  return `${code ? `[${code}] ` : ""}${message}`.replace(/\s+/g, " ").slice(0, 240);
}

async function main() {
  loadEnvFiles();
  const host = process.env.SMTP_HOST || "smtp.qq.com";
  const port = Number(process.env.SMTP_PORT || 465);
  const user = process.env.SMTP_USER || "2104711366@qq.com";
  const pass = process.env.SMTP_PASS || "";
  const from = process.env.SMTP_FROM || `羽球局 <${user}>`;
  const to = process.argv.find((arg) => arg.startsWith("--to="))?.slice(5);

  console.log("SMTP 配置自检");
  console.log(line);
  console.log(`  服务器   : ${host}:${port}`);
  console.log(`  登录账号 : ${user}`);
  console.log(`  发件人   : ${from}`);
  console.log(`  授权码   : ${pass ? `已填（${mask(pass)}）` : "未填写"}`);
  console.log(line);

  if (!pass) {
    console.error("✗ SMTP_PASS 为空。请编辑项目根目录 .env.local，填入 QQ 邮箱的 16 位授权码；");
    console.error("  改完必须重启：sudo bash deploy.sh restart");
    process.exitCode = 1;
    return;
  }

  process.stdout.write(`[1/3] 测试出站 TCP ${host}:${port} ... `);
  const probe = await tcpProbe(host, port);
  console.log(probe.ok ? "通" : `不通（${probe.code}: ${probe.message}）`);
  if (!probe.ok) {
    console.error("");
    console.error("✗ 服务器连不上 SMTP 端口，验证码一定发不出去。按顺序试：");
    console.error(`  1) 换 587 端口（QQ 邮箱支持 STARTTLS）：把 .env.local 改成 SMTP_PORT=587`);
    console.error(`     本项目会自动用 STARTTLS，改完执行 sudo bash deploy.sh restart，再跑一次本命令。`);
    console.error("  2) 若 587 也不通，说明沙箱 / 云厂商封了出站 SMTP。联系服务商放行，");
    console.error("     或改用走 HTTPS 的邮件 API（腾讯云 SES / Resend 等）。");
    console.error("  3) 注意：浏览器能打开网页 ≠ 服务器能连 465/587，两者是不同方向的网络。");
    process.exitCode = 1;
    return;
  }

  const nodemailer = await loadNodemailer();
  const transporter = nodemailer.createTransport({
    host,
    port,
    secure: port === 465,
    auth: { user, pass },
    connectionTimeout: 15_000,
    greetingTimeout: 15_000,
    socketTimeout: 20_000,
  });

  try {
    process.stdout.write("[2/3] 测试 SMTP 登录 ... ");
    await transporter.verify();
    console.log("成功");
  } catch (error) {
    console.log(`失败（${brief(error)}）`);
    console.error("");
    console.error("✗ 端口通但登录被拒，几乎都是授权码问题：");
    console.error("  1) QQ 邮箱 → 设置 → 账户 → 开启「POP3/SMTP 服务」，重新生成 16 位授权码；");
    console.error("  2) 授权码不是 QQ 登录密码；SMTP_USER 必须和生成授权码的邮箱一致；");
    console.error("  3) 改完 .env.local 后执行 sudo bash deploy.sh restart 再测。");
    process.exitCode = 1;
    return;
  }

  if (!to) {
    console.log("[3/3] 跳过实际发信（加 --to=收件邮箱 可真发一封测试邮件）");
    console.log("");
    console.log("✓ 配置正常。若网页上仍提示发送失败，请查看服务端日志：");
    console.log("  bash deploy.sh logs");
  } else {
    process.stdout.write(`[3/3] 发送测试邮件到 ${to} ... `);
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
