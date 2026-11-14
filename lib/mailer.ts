import nodemailer from "nodemailer";

const DEFAULT_USER = "2104711366@qq.com";

export function mailConfigured(): boolean {
  return Boolean(process.env.SMTP_PASS);
}

export type MailPurpose = "register" | "reset";

export async function sendVerificationMail(
  email: string,
  code: string,
  purpose: MailPurpose,
): Promise<void> {
  const pass = process.env.SMTP_PASS;
  if (!pass) {
    throw new Error(
      "邮件服务未配置：请在 .env.local 里填写 SMTP_PASS（QQ 邮箱授权码）",
    );
  }

  const user = process.env.SMTP_USER || DEFAULT_USER;
  const host = process.env.SMTP_HOST || "smtp.qq.com";
  const port = Number(process.env.SMTP_PORT || 465);
  const from = process.env.SMTP_FROM || `羽球局 <${user}>`;

  const transporter = nodemailer.createTransport({
    host,
    port,
    secure: port === 465,
    auth: { user, pass },
    connectionTimeout: 15_000,
    greetingTimeout: 15_000,
    socketTimeout: 20_000,
  });

  const title = purpose === "register" ? "注册验证码" : "重置密码验证码";
  const action = purpose === "register" ? "注册账号" : "重置密码";

  await transporter.sendMail({
    from,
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
}
