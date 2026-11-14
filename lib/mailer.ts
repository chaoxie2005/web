import dns from "node:dns";
import nodemailer from "nodemailer";

const DEFAULT_USER = "2104711366@qq.com";

// 有些沙箱分配了 IPv6 地址、但 IPv6 出站被拒；smtp.qq.com 又有 AAAA 记录，
// Node 若优先连 IPv6 就会立刻 ECONNREFUSED 且不一定回退 IPv4。
// 显式设置 SMTP_FORCE_IPV4=1 可强制优先 IPv4（先用 npm run mail:check 确认 IPv4 确实通）。
if (process.env.SMTP_FORCE_IPV4 === "1" || process.env.SMTP_FORCE_IPV4 === "true") {
  dns.setDefaultResultOrder("ipv4first");
}

export function mailConfigured(): boolean {
  return Boolean(process.env.SMTP_PASS);
}

export type MailPurpose = "register" | "reset";

type SmtpSettings = {
  host: string;
  port: number;
  user: string;
  from: string;
  proxy?: string;
};

function settings(): SmtpSettings {
  const user = process.env.SMTP_USER || DEFAULT_USER;
  return {
    host: process.env.SMTP_HOST || "smtp.qq.com",
    port: Number(process.env.SMTP_PORT || 465),
    user,
    from: process.env.SMTP_FROM || `羽球局 <${user}>`,
    // 有些沙箱规定所有外网流量必须走 HTTP 代理；显式设置后 nodemailer 用 CONNECT 建隧道
    proxy: process.env.SMTP_PROXY?.trim() || undefined,
  };
}

/** nodemailer 的原始错误对用户毫无帮助，这里翻成能直接照着修的一句话。 */
function explain(error: unknown, cfg: SmtpSettings): string {
  const raw = error as {
    code?: string;
    responseCode?: number;
    response?: string;
  } | null;
  const code = raw?.code ?? "";
  const message = error instanceof Error ? error.message : String(error);
  const detail = `${code ? `[${code}] ` : ""}${message}`;

  if (
    code === "EAUTH" ||
    raw?.responseCode === 535 ||
    /535|invalid login|authentication failed|认证失败/i.test(message)
  ) {
    return (
      `SMTP 登录被拒绝：${detail}。请确认 SMTP_PASS 是 QQ 邮箱` +
      `「设置 → 账户 → POP3/SMTP 服务」生成的 16 位授权码（不是 QQ 登录密码），` +
      `且 SMTP_USER=${cfg.user} 与授权码所属邮箱一致、服务处于开启状态。`
    );
  }
  if (
    ["ECONNREFUSED", "ETIMEDOUT", "ESOCKET", "ECONNRESET", "EHOSTUNREACH", "ENOTFOUND", "EAI_AGAIN"].includes(code) ||
    /timeout|timed out|connection closed|greeting/i.test(message)
  ) {
    return (
      `连不上 SMTP 服务器 ${cfg.host}:${cfg.port}：${detail}。` +
      `多半是服务器 / 沙箱没放行出站 ${cfg.port} 端口，或网络不通。` +
      `在服务器上执行 npm run mail:check 可一键定位。`
    );
  }
  if (code === "EENVELOPE" || /550|553|sender|mail from/i.test(message)) {
    return (
      `发件人被拒：${detail}。QQ 邮箱要求 SMTP_FROM 里的邮箱地址与 SMTP_USER 一致，` +
      `且发件邮箱已开启 SMTP 服务。`
    );
  }
  return `邮件发送失败：${detail}。可在服务器上执行 npm run mail:check 查看详细诊断。`;
}

export async function sendVerificationMail(
  email: string,
  code: string,
  purpose: MailPurpose,
): Promise<void> {
  const pass = process.env.SMTP_PASS;
  if (!pass) {
    throw new Error(
      "邮件服务未配置：请在 .env.local 里填写 SMTP_PASS（QQ 邮箱授权码），改完执行 sudo bash deploy.sh restart 重启服务",
    );
  }

  const cfg = settings();
  const transporter = nodemailer.createTransport({
    host: cfg.host,
    port: cfg.port,
    secure: cfg.port === 465,
    auth: { user: cfg.user, pass },
    ...(cfg.proxy ? { proxy: cfg.proxy } : {}),
    // 保持比常见 HTTPS 网关的请求超时更短：出站端口被静默丢包时，
    // 要让后端先把可读错误返回给页面，而不是等网关超时后丢一个 HTML 502。
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 12_000,
  });

  const title = purpose === "register" ? "注册验证码" : "重置密码验证码";
  const action = purpose === "register" ? "注册账号" : "重置密码";

  try {
    await transporter.sendMail({
      from: cfg.from,
      to: email,
      subject: `【羽球局】${title}`,
      text: `你的${action}验证码是 ${code}，10 分钟内有效。如果不是本人操作，请忽略这封邮件。`,
      html: `
      <div style="background:#071811;padding:32px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI','PingFang SC','Microsoft YaHei',sans-serif;color:#f4f8f5">
        <div style="max-width:420px;margin:0 auto;background:#0b2018;border:1px solid #1f4436;border-radius:20px;padding:28px">
          <p style="margin:0;font-size:13px;color:#9db3a6">羽球局</p>
          <h1 style="margin:10px 0 0;font-size:20px">${title}</h1>
          <p style="margin:16px 0 8px;font-size:13px;color:#9db3a6">你的验证码</p>
          <p style="margin:0;font-size:34px;font-weight:800;letter-spacing:8px;color:#c9f65a">${code}</p>
          <p style="margin:18px 0 0;font-size:12px;line-height:1.7;color:#9db3a6">
            用于${action}，10 分钟内有效。如果不是本人操作，请忽略这封邮件。
          </p>
        </div>
      </div>
    `,
    });
  } catch (error) {
    // 完整错误只进服务端日志（journalctl / deploy.sh logs），不回传浏览器。
    console.error("[mailer] 验证码邮件发送失败", {
      to: email,
      host: cfg.host,
      port: cfg.port,
      user: cfg.user,
      from: cfg.from,
      error,
    });
    throw new Error(explain(error, cfg));
  } finally {
    transporter.close();
  }
}
