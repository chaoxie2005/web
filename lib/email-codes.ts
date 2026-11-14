import crypto from "node:crypto";
import { devDeleteEmailCode, devReadEmailCode, devSaveEmailCode, } from "@/lib/mysql-store";
import { sendVerificationMail, type MailPurpose } from "@/lib/mailer";
export const CODE_TTL_MINUTES = 10;
export const RESEND_SECONDS = 60;
const TTL_MS = CODE_TTL_MINUTES * 60000;
const COOLDOWN_MS = RESEND_SECONDS * 1000;
const HOUR_MS = 60 * 60000;
const MAX_PER_HOUR = 5;
const MAX_ATTEMPTS = 5;
export class EmailCodeError extends Error {
    status: number;
    constructor(message: string, status = 400) {
        super(message);
        this.status = status;
    }
}
export function isEmail(value: string): boolean {
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}
function keyOf(email: string, purpose: MailPurpose): string {
    return `${purpose}:${email.trim().toLowerCase()}`;
}
function hashCode(email: string, purpose: MailPurpose, code: string): string {
    return crypto
        .createHash("sha256")
        .update(`${email.trim().toLowerCase()}:${purpose}:${code}:${process.env.EMAIL_CODE_SECRET ?? "badminton-local"}`)
        .digest("hex");
}
async function sendCodeInner(email: string, purpose: MailPurpose): Promise<{
    cooldown: number;
}> {
    const normalized = email.trim().toLowerCase();
    if (!isEmail(normalized)) {
        throw new EmailCodeError("请输入有效的邮箱地址");
    }
    const key = keyOf(normalized, purpose);
    const now = Date.now();
    const previous = await devReadEmailCode(key);
    if (previous) {
        const wait = Math.ceil((previous.sentAt + COOLDOWN_MS - now) / 1000);
        if (wait > 0) {
            throw new EmailCodeError(`发送太频繁，请 ${wait} 秒后再试`, 429);
        }
    }
    let windowStart = now;
    let sentCount = 0;
    if (previous && now - previous.windowStart < HOUR_MS) {
        windowStart = previous.windowStart;
        sentCount = previous.sentCount;
    }
    if (sentCount >= MAX_PER_HOUR) {
        throw new EmailCodeError("该邮箱发送次数过多，请一小时后再试", 429);
    }
    const code = String(crypto.randomInt(100000, 1000000));
    const hash = hashCode(normalized, purpose, code);
    // 发邮件前先占用冷却时间，防止同一邮箱并发发送多封邮件。
    await devSaveEmailCode(key, {
        hash,
        expiresAt: now + TTL_MS,
        sentAt: now,
        attempts: 0,
        windowStart,
        sentCount: sentCount + 1,
    });
    try {
        await sendVerificationMail(normalized, code, purpose);
    }
    catch (error) {
        const latest = await devReadEmailCode(key);
        if (latest?.hash === hash) {
            if (previous)
                await devSaveEmailCode(key, previous);
            else
                await devDeleteEmailCode(key);
        }
        throw new EmailCodeError(error instanceof Error
            ? error.message
            : "验证码发送失败，请稍后重试", 502);
    }
    return { cooldown: RESEND_SECONDS };
}

function shortError(error: unknown): string {
    const message = error instanceof Error ? error.message : String(error);
    return message.replace(/\s+/g, " ").slice(0, 180);
}

/** 底层异常统一翻成用户看得懂的提示，避免页面只显示一句含糊的「验证码发送失败」。 */
export async function sendCode(email: string, purpose: MailPurpose): Promise<{
    cooldown: number;
}> {
    try {
        return await sendCodeInner(email, purpose);
    }
    catch (error) {
        if (error instanceof EmailCodeError)
            throw error;
        console.error("[email-codes] 发送验证码异常", error);
        throw new EmailCodeError(
            `验证码服务异常：${shortError(error)}。请确认 MySQL 可连且已执行 npm run db:init（需要 email_codes 表）`,
            502,
        );
    }
}
export async function verifyCode(email: string, purpose: MailPurpose, code: string): Promise<boolean> {
    const normalized = email.trim().toLowerCase();
    const value = code.trim();
    if (!/^\d{6}$/.test(value))
        return false;
    const key = keyOf(normalized, purpose);
    const entry = await devReadEmailCode(key);
    if (!entry)
        return false;
    if (!entry.hash || entry.expiresAt <= Date.now() || entry.attempts >= MAX_ATTEMPTS) {
        return false;
    }
    entry.attempts += 1;
    const expected = Buffer.from(entry.hash, "hex");
    const actual = Buffer.from(hashCode(normalized, purpose, value), "hex");
    const ok = expected.length === actual.length && crypto.timingSafeEqual(expected, actual);
    // 验证成功即消费，保留发送窗口，避免通过成功验证/过期重置频率限制。
    if (ok || entry.attempts >= MAX_ATTEMPTS)
        entry.hash = "";
    await devSaveEmailCode(key, entry);
    return ok;
}
