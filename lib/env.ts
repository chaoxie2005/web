import { mysqlConfig } from "@/lib/mysql";

/** 是否显式配置了 MySQL 连接（不配置时应用回落到 localhost:3306/badminton）。 */
export function mysqlConfigured(): boolean {
  return Boolean(
    process.env.MYSQL_URL ||
      process.env.MYSQL_HOST ||
      process.env.DATABASE_URL,
  );
}

/** 脱敏后的连接摘要，用于日志与部署诊断。 */
export function mysqlSummary(): string {
  const config = mysqlConfig();
  return `${config.user}@${config.host}:${config.port}/${config.database}`;
}
