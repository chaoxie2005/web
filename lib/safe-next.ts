/** 登录和邮箱回调只允许跳转到本站路径。 */
export function safeNext(raw: unknown): string {
  if (
    typeof raw !== "string" ||
    !raw.startsWith("/") ||
    raw.startsWith("//") ||
    /[\\\u0000-\u0020\u007f]/.test(raw)
  ) {
    return "/boards";
  }

  // 点路径归一化后也可能变成 //host，返回归一化后的安全路径。
  const url = new URL(raw, "https://badminton.invalid");
  if (url.origin !== "https://badminton.invalid" || url.pathname.startsWith("//")) {
    return "/boards";
  }
  return `${url.pathname}${url.search}${url.hash}`;
}
