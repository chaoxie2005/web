import dns from "node:dns";
import nodemailer from "nodemailer";

const DEFAULT_USER = "2104711366@qq.com";

/**
 * 两种发信通道，配置了 MAIL_API_KEY 就优先走 HTTPS 邮件 API，否则走传统 SMTP。
 *
 * 有些沙箱/云环境只放行 80/443 出站（465/587/25 全部 ECONNREFUSED），
 * 此时 SMTP 无论如何都发不出去，必须换成走 443 的 REST 发信服务。
 *
 *   MAIL_PROVIDER=brevo | resend | generic
 *   MAIL_API_KEY=...           服务端的 API Key
 *   MAIL_FROM=羽球局 <发件邮箱>  Brevo 必须是后台已验证的 sender
 *   MAIL_API_URL=...           generic 时必填（自建中继，接受 Resend 格式 JSON）
 */
export function mailConfigured(): boolean {
  return Boolean(process.env.MAIL_API_KEY || process.env.SMTP_PASS);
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

// 有些沙箱分配了 IPv6 地址、但 IPv6 出站被拒；smtp.qq.com 又有 AAAA 记录，
// Node 若优先连 IPv6 就会立刻 ECONNREFUSED 且不一定回退 IPv4。
// 显式设置 SMTP_FORCE_IPV4=1 可强制优先 IPv4（先用 npm run mail:check 确认 IPv4 确实通）。
if (process.env.SMTP_FORCE_IPV4 === "1" || process.env.SMTP_FORCE_IPV4 === "true") {
  dns.setDefaultResultOrder("ipv4first");
}

type MailProvider = "brevo" | "resend" | "generic";

type HttpSettings = {
  provider: MailProvider;
  url: string;
  apiKey: string;
  fromRaw: string;
  fromName: string;
  fromEmail: string;
};

const PROVIDER_DEFAULTS: Record<MailProvider, string> = {
  brevo: "https://api.brevo.com/v3/smtp/email",
  resend: "https://api.resend.com/emails",
  generic: "",
};

function httpSettings(): HttpSettings {
  const rawProvider = (process.env.MAIL_PROVIDER || "resend").trim().toLowerCase();
  const provider: MailProvider =
    rawProvider === "brevo" || rawProvider === "generic" ? rawProvider : "resend";
  const apiKey = process.env.MAIL_API_KEY?.trim() || "";
  const url = process.env.MAIL_API_URL?.trim() || PROVIDER_DEFAULTS[provider];
  if (!url) {
    throw new Error(
      "MAIL_PROVIDER=generic 时必须同时填写 MAIL_API_URL（自建发信中继的完整地址）",
    );
  }
  const fromRaw =
    process.env.MAIL_FROM?.trim() ||
    (provider === "resend" ? "羽球局 <onboarding@resend.dev>" : "");
  if (!fromRaw) {
    throw new Error(
      "走邮件 API 发信必须填写 MAIL_FROM。Brevo 请填后台已验证的 sender 邮箱，例如：MAIL_FROM=羽球局 <2104711366@qq.com>",
    );
  }
  const matched = fromRaw.match(/^\s*(.*?)\s*<([^>]+)>\s*$/);
  return {
    provider,
    url,
    apiKey,
    fromRaw,
    fromName: matched?.[1]?.trim() || "羽球局",
    fromEmail: (matched?.[2] || fromRaw).trim(),
  };
}

function buildHttpRequest(
  cfg: HttpSettings,
  email: string,
  subject: string,
  text: string,
  html: string,
): { headers: Record<string, string>; body: Record<string, unknown> } {
  if (cfg.provider === "brevo") {
    return {
      headers: {
        "Content-Type": "application/json",
        "api-key": cfg.apiKey,
        accept: "application/json",
      },
      body: {
        sender: { name: cfg.fromName, email: cfg.fromEmail },
        to: [{ email }],
        subject,
        textContent: text,
        htmlContent: html,
      },
    };
  }
  // resend 与 generic（自建中继）都用同一份 Resend 兼容格式
  return {
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${cfg.apiKey}`,
    },
    body: { from: cfg.fromRaw, to: [email], subject, text, html },
  };
}

function brief(error: unknown): string {
  const code = (error as { code?: string } | null)?.code ?? "";
  const message = error instanceof Error ? error.message : String(error);
  return `${code ? `[${code}] ` : ""}${message}`.replace(/\s+/g, " ").slice(0, 200);
}

function explainHttpError(status: number, body: string): string {
  const detail = body.replace(/\s+/g, " ").slice(0, 220) || "（无响应体）";
  if (status === 401 || status === 403) {
    return `邮件 API 认证失败（HTTP ${status}）：${detail}。检查 MAIL_API_KEY 是否复制完整、是否用的是 REST API Key（Brevo 不是 SMTP key）。`;
  }
  if (status === 400 || status === 422) {
    return (
      `邮件 API 拒绝了发件人或参数（HTTP ${status}）：${detail}。` +
      `Brevo：MAIL_FROM 里的邮箱必须先在后台 Senders 里点过验证链接；` +
      `Resend：onboarding@resend.dev 只能发给注册 Resend 时用的邮箱，发给别人需要先验证自有域名。`
    );
  }
  if (status === 429) {
    return `邮件 API 触发限流 / 当日额度用尽（HTTP 429）：${detail}。Resend 免费版 100 封/天、3000 封/月；Brevo 免费版 300 封/天。`;
  }
  if (status >= 500) {
    return `邮件服务端暂时异常（HTTP ${status}）：${detail}。稍后重试，或到服务商后台看 Logs。`;
  }
  return `邮件 API 返回 HTTP ${status}：${detail}`;
}

async function sendViaHttp(
  cfg: HttpSettings,
  email: string,
  subject: string,
  text: string,
  html: string,
): Promise<void> {
  const { headers, body } = buildHttpRequest(cfg, email, subject, text, html);
  let response: Response;
  try {
    response = await fetch(cfg.url, {
      method: "POST",
      headers,
      body: JSON.stringify(body),
      // 别让请求挂到网关超时后只剩一个 HTML 502，先把可读错误返回给页面
      signal: AbortSignal.timeout(10_000),
      cache: "no-store",
    });
  } catch (error) {
    console.error("[mailer] 邮件 API 请求失败", { url: cfg.url, provider: cfg.provider, error });
    throw new Error(
      `连不上邮件 API ${cfg.url}：${brief(error)}。请确认服务器 443 出站可用（npm run mail:check）。`,
    );
  }
  if (!response.ok) {
    const text = await response.text().catch(() => "");
    console.error("[mailer] 邮件 API 返回错误", {
      url: cfg.url,
      provider: cfg.provider,
      status: response.status,
      body: text,
    });
    throw new Error(explainHttpError(response.status, text));
  }
}

/** nodemailer 的原始错误对用户毫无帮助，这里翻成能直接照着修的一句话。 */
function explainSmtp(error: unknown, cfg: SmtpSettings): string {
  const raw = error as { code?: string; responseCode?: number } | null;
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
      `多半是服务器 / 沙箱只放行 80/443 出站。本环境请改用 MAIL_PROVIDER=brevo 走 HTTPS 邮件 API，` +
      `详见 README；也可执行 npm run mail:check 诊断。`
    );
  }
  if (code === "EENVELOPE" || /550|553|sender|mail from/i.test(message)) {
    return `发件人被拒：${detail}。QQ 邮箱要求 SMTP_FROM 里的邮箱地址与 SMTP_USER 一致。`;
  }
  return `邮件发送失败：${detail}。可在服务器上执行 npm run mail:check 查看详细诊断。`;
}

export async function sendVerificationMail(
  email: string,
  code: string,
  purpose: MailPurpose,
): Promise<void> {
  const title = purpose === "register" ? "注册验证码" : "重置密码验证码";
  const action = purpose === "register" ? "注册账号" : "重置密码";
  const subject = `【羽球局】${title}`;
  const text = `你的${action}验证码是 ${code}，10 分钟内有效。如果不是本人操作，请忽略这封邮件。`;
  const html = `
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
    `;

  // 优先 HTTPS 邮件 API（只要 443 出站就能用）
  if (process.env.MAIL_API_KEY?.trim()) {
    await sendViaHttp(httpSettings(), email, subject, text, html);
    return;
  }

  const pass = process.env.SMTP_PASS;
  if (!pass) {
    throw new Error(
      "邮件服务未配置：本环境封了出站 SMTP，建议按 README 配置 MAIL_PROVIDER=brevo + MAIL_API_KEY 走 443；" +
        "若 SMTP 可用，则填 SMTP_PASS（QQ 邮箱授权码），改完执行 sudo bash deploy.sh restart",
    );
  }

  const cfg = settings();
  const transporter = nodemailer.createTransport({
    host: cfg.host,
    port: cfg.port,
    secure: cfg.port === 465,
    auth: { user: cfg.user, pass },
    ...(cfg.proxy ? { proxy: cfg.proxy } : {}),
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 12_000,
  });

  try {
    await transporter.sendMail({ from: cfg.from, to: email, subject, text, html });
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
    throw new Error(explainSmtp(error, cfg));
  } finally {
    transporter.close();
  }
}
