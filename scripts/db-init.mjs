#!/usr/bin/env node
/**
 * MySQL 初始化脚本。
 *
 *   node scripts/db-init.mjs          # 创建数据库 + 建表（可重复执行）
 *   node scripts/db-init.mjs --check  # 只检查连通性与版本，不建表
 *
 * 配置项与 lib/mysql.ts 完全一致：
 *   MYSQL_URL 或 MYSQL_HOST / MYSQL_PORT / MYSQL_USER / MYSQL_PASSWORD /
 *   MYSQL_DATABASE / MYSQL_SSL
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import mysql from "mysql2/promise";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const schemaPath = path.join(root, "mysql", "schema.sql");
const checkOnly = process.argv.includes("--check");

/** 独立脚本不会像 Next.js 那样自动加载 .env，这里补上；命令行环境变量优先。 */
function loadEnvFiles() {
  const fromFiles = {};
  for (const name of [".env", ".env.local"]) {
    const file = path.join(root, name);
    if (!fs.existsSync(file)) continue;
    for (const line of fs.readFileSync(file, "utf8").split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith("#")) continue;
      const eq = trimmed.indexOf("=");
      if (eq < 0) continue;
      const key = trimmed.slice(0, eq).trim();
      let value = trimmed.slice(eq + 1).trim();
      if (
        (value.startsWith('"') && value.endsWith('"')) ||
        (value.startsWith("'") && value.endsWith("'"))
      ) {
        value = value.slice(1, -1);
      }
      fromFiles[key] = value;
    }
  }
  for (const [key, value] of Object.entries(fromFiles)) {
    if (process.env[key] === undefined) process.env[key] = value;
  }
}

function readConfig() {
  const raw = (process.env.MYSQL_URL || process.env.DATABASE_URL || "").trim();
  let fromUrl = {};
  if (raw) {
    let url;
    try {
      url = new URL(raw);
    } catch {
      throw new Error(
        "MYSQL_URL 格式不正确，示例：mysql://admin:pass@host:3306/badminton",
      );
    }
    fromUrl = {
      host: url.hostname,
      port: Number(url.port) || 3306,
      user: url.username ? decodeURIComponent(url.username) : undefined,
      password: url.password ? decodeURIComponent(url.password) : undefined,
      database: url.pathname.replace(/^\/+/, "") || undefined,
    };
  }

  const config = {
    host: process.env.MYSQL_HOST?.trim() || fromUrl.host || "127.0.0.1",
    port: Number(process.env.MYSQL_PORT) || fromUrl.port || 3306,
    user: process.env.MYSQL_USER?.trim() || fromUrl.user || "root",
    password: process.env.MYSQL_PASSWORD ?? fromUrl.password ?? "",
    database: process.env.MYSQL_DATABASE?.trim() || fromUrl.database || "badminton",
    connectTimeout: 10_000,
  };
  if (process.env.MYSQL_SSL === "1" || process.env.MYSQL_SSL === "true") {
    config.ssl = { rejectUnauthorized: false };
  }
  if (!/^[A-Za-z0-9_]+$/.test(config.database)) {
    throw new Error(`数据库名只能包含字母、数字和下划线：${config.database}`);
  }
  return config;
}

function splitStatements(sql) {
  return sql
    .split(/\r?\n/)
    .filter((line) => !/^\s*--/.test(line))
    .join("\n")
    .split(";")
    .map((statement) => statement.trim())
    .filter(Boolean);
}

function connectionHint(config, error) {
  const hints = [
    `MySQL 连接失败：${error.code || ""} ${error.message}`.trim(),
    `目标：${config.user}@${config.host}:${config.port}/${config.database}`,
  ];
  if (["ETIMEDOUT", "ECONNREFUSED", "ENOTFOUND", "EHOSTUNREACH"].includes(error.code)) {
    hints.push(
      "请确认：① MySQL 服务已启动；② 该地址提供的是原生 MySQL TCP（不是 HTTPS/HTTP 代理）；",
      "③ 服务器安全组/防火墙已放行 3306；④ 如果是端口转发域名，需换成可直连的 host:port 或建立 TCP 隧道。",
    );
  }
  if (error.code === "ER_ACCESS_DENIED_ERROR") {
    hints.push("用户名或密码不正确，或该账号不允许从当前 IP 登录。");
  }
  return hints.join("\n");
}

async function main() {
  loadEnvFiles();
  const config = readConfig();
  const { database, ...serverConfig } = config;
  console.log(`[*] 连接 ${config.user}@${config.host}:${config.port} ...`);

  let connection;
  try {
    connection = await mysql.createConnection(serverConfig);
  } catch (error) {
    throw new Error(connectionHint(config, error));
  }

  try {
    const [versionRows] = await connection.query("SELECT VERSION() AS version");
    console.log(`[*] MySQL 版本：${versionRows[0].version}`);

    if (checkOnly) {
      const [dbs] = await connection.query(
        "SELECT SCHEMA_NAME FROM information_schema.SCHEMATA WHERE SCHEMA_NAME = ?",
        [database],
      );
      console.log(
        dbs.length
          ? `[✓] 数据库 ${database} 已存在，连接正常`
          : `[!] 连接正常，但数据库 ${database} 尚不存在（请去掉 --check 执行建库）`,
      );
      return;
    }

    await connection.query(
      `CREATE DATABASE IF NOT EXISTS \`${database}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`,
    );
    console.log(`[✓] 数据库 ${database} 已就绪`);
    await connection.query(`USE \`${database}\``);

    const statements = splitStatements(fs.readFileSync(schemaPath, "utf8"));
    let created = 0;
    for (const statement of statements) {
      await connection.query(statement);
      created += 1;
    }
    console.log(`[✓] 已执行 ${created} 条建表语句`);

    const [tables] = await connection.query("SHOW TABLES");
    console.log(`[✓] 当前共 ${tables.length} 张表：`);
    console.log(
      tables.map((row) => `    - ${Object.values(row)[0]}`).join("\n"),
    );
  } finally {
    await connection.end();
  }
}

main().catch((error) => {
  console.error(`[✗] ${error.message}`);
  process.exitCode = 1;
});
