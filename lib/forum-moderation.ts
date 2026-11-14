import { AppError } from "@/lib/errors";

/**
 * 论坛内容治理：敏感词与评论发布限流。
 *
 * - 敏感词默认只拦最典型的广告/引流话术，站点可通过环境变量
 *   FORUM_BLOCKED_WORDS（英文逗号分隔）追加自己的词表，留空字符串可禁用内置词表。
 * - 限流是单进程内存滑动窗口，用于挡住脚本连发；多实例部署时应换成 Redis
 *   或在数据库层做同样的计数。可通过环境变量调整窗口与阈值。
 */

const BUILTIN_BLOCKED_WORDS = [
  "加微信领福利",
  "刷单兼职",
  "博彩开户",
  "免费领彩金",
  "私彩投注",
  "代充返利",
];

function configuredWords(): string[] {
  const raw = process.env.FORUM_BLOCKED_WORDS;
  const extra = raw === undefined ? [] : raw.split(",");
  const base = raw === "" ? [] : BUILTIN_BLOCKED_WORDS;
  return [...base, ...extra]
    .map((word) => word.trim().toLowerCase())
    .filter(Boolean);
}

/** 去掉空白与常见分隔符，避免用空格、标点绕过检测。 */
function compact(text: string): string {
  return text
    .toLowerCase()
    .replace(/[\s\u200b-\u200d\ufeff.,!?~_\-*/\\|:;，。！？、…·（）()\[\]{}"'“”‘’]/g, "");
}

/** 命中即拒绝，且不回显具体命中词，避免变成绕过提示。 */
export function assertCleanContent(text: string): void {
  if (!text) return;
  const normalized = compact(text);
  for (const word of configuredWords()) {
    if (normalized.includes(compact(word))) {
      throw new AppError("BAD_REQUEST", "内容包含不合适的词语，请修改后再发布");
    }
  }
}

const RATE_WINDOW_MS = Math.max(
  1_000,
  Number(process.env.FORUM_COMMENT_RATE_WINDOW_MS ?? 10_000) || 10_000,
);
const RATE_MAX = Math.max(
  1,
  Number(process.env.FORUM_COMMENT_RATE_MAX ?? 8) || 8,
);

const attempts = new Map<string, number[]>();

/** 同一用户在滑动窗口内最多发起 N 次评论发布（含被拒绝的尝试）。 */
export function assertCommentRate(userId: string): void {
  const now = Date.now();
  const recent = (attempts.get(userId) ?? []).filter(
    (at) => now - at < RATE_WINDOW_MS,
  );
  if (recent.length >= RATE_MAX) {
    throw new AppError("CONFLICT", "评论太频繁了，歇一会儿再发");
  }
  recent.push(now);
  attempts.set(userId, recent);
  // Map 只增不删会缓慢膨胀，偶尔清掉过期用户。
  if (attempts.size > 2_000) {
    for (const [key, value] of attempts) {
      if (value.every((at) => now - at >= RATE_WINDOW_MS)) attempts.delete(key);
    }
  }
}

