#!/usr/bin/env node
/**
 * 邮箱验证码发不出去时，用命令行直接创建 / 重置管理员账号（写 MySQL，不经邮件）。
 *
 *   npm run admin:create -- --email=you@qq.com --name=谢超
 *   npm run admin:create -- --email=you@qq.com --password=自定义密码
 *
 * 不传 --password 时随机生成并只打印一次，避免密码留在 shell history 里。
 * 已存在同邮箱账号时会重置密码并置为管理员，不会重复建号。
 */
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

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

function readConfig() {
  const raw = (process.env.MYSQL_URL || process.env.DATABASE_URL || "").trim();
  let fromUrl = {};
  if (raw) {
    const url = new URL(raw);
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
  return config;
}

function arg(name) {
  return process.argv
    .find((item) => item.startsWith(`--${name}=`))
    ?.slice(name.length + 3);
}

/** 与 lib/mysql-store.ts 的 hashPassword / verifyPassword 保持同一格式：salt:hash */
function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString("hex");
  const hash = crypto.scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${hash}`;
}

async function loadDriver() {
  try {
    const mod = await import("mysql2/promise");
    return mod.default ?? mod;
  } catch (error) {
    if (error?.code === "ERR_MODULE_NOT_FOUND") {
      throw new Error("找不到 mysql2，请先在项目根目录执行 npm install（或 npm ci）");
    }
    throw error;
  }
}

async function main() {
  loadEnvFiles();
  const email = (arg("email") || "").trim().toLowerCase();
  const name = (arg("name") || "").trim();
  const password = arg("password") || crypto.randomBytes(9).toString("base64url");

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new Error("请传 --email=有效邮箱，例如：npm run admin:create -- --email=you@qq.com");
  }
  if (password.length < 6) {
    throw new Error("密码至少 6 位");
  }

  const config = readConfig();
  const mysql = await loadDriver();
  const { database, ...serverConfig } = config;

  const connection = await mysql.createConnection(serverConfig);
  try {
    await connection.query(
      `CREATE DATABASE IF NOT EXISTS \`${database}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`,
    );
    await connection.query(`USE \`${database}\``);

    const [tables] = await connection.query("SHOW TABLES LIKE 'users'");
    if (!Array.isArray(tables) || tables.length === 0) {
      throw new Error("users 表不存在，请先执行 npm run db:init");
    }

    const [rows] = await connection.query(
      "SELECT id, name, is_admin FROM users WHERE email = ?",
      [email],
    );
    const existing = Array.isArray(rows) ? rows[0] : undefined;
    const passwordHash = hashPassword(password);

    if (existing) {
      await connection.query(
        "UPDATE users SET password_hash = ?, is_admin = 1, is_guest = 0 WHERE id = ?",
        [passwordHash, existing.id],
      );
      console.log(`✓ 已重置现有账号：${email}（${existing.name}），并设为管理员`);
    } else {
      await connection.query(
        `INSERT INTO users (id, email, name, is_guest, is_admin, password_hash, created_at)
         VALUES (?, ?, ?, 0, 1, ?, ?)`,
        [
          crypto.randomUUID(),
          email,
          name || email.split("@")[0],
          passwordHash,
          new Date().toISOString(),
        ],
      );
      console.log(`✓ 已创建管理员账号：${email}（${name || email.split("@")[0]}）`);
    }

    console.log("");
    console.log("  登录邮箱 : " + email);
    console.log("  登录密码 : " + password + (arg("password") ? "" : "  ← 随机生成，只显示这一次，请立刻保存"));
    console.log("");
    console.log("到 /login 用「邮箱 + 密码」登录即可；/admin 后台需要管理员权限，本脚本已写入 users.is_admin=1。");
    console.log("如果 .env.local 的 ADMIN_EMAILS 里也有这个邮箱，重启后它同时是内置管理员。");
  } finally {
    await connection.end();
  }
}

main().catch((error) => {
  console.error("✗ " + (error instanceof Error ? error.message : String(error)));
  process.exitCode = 1;
});
