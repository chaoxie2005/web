/**
 * 内置超级管理员通过环境变量 ADMIN_EMAILS 指定（逗号分隔，大小写不敏感）。
 * 只认邮箱，游客没有邮箱，因此不会误授权。
 */
export function adminEnvEmails(): string[] {
  return (process.env.ADMIN_EMAILS ?? "")
    .split(",")
    .map((item) => item.trim().toLowerCase())
    .filter(Boolean);
}

export function isAdminEmail(email: string | null | undefined): boolean {
  if (!email) return false;
  return adminEnvEmails().includes(email.trim().toLowerCase());
}
