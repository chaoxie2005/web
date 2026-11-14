import { AsyncLocalStorage } from "node:async_hooks";
import mysql, {
  type Pool,
  type PoolConnection,
  type ResultSetHeader,
} from "mysql2/promise";

/**
 * MySQL 数据访问层。
 *
 * 业务层（lib/mysql-store.ts、lib/drivers/mysql-vision.ts）沿用
 * `getDb().prepare(sql).get/all/run()` 的写法，但这里全部是 **异步** 的：
 *   - `withLock` 保证同一时刻只有一段业务代码在跑（保留原 SQLite 单实例串行语义），
 *     并通过 AsyncLocalStorage 把一段业务绑定到同一个连接上，事务才不会串连接。
 *   - 锁外的零散查询直接走连接池，不占用事务连接。
 */

export type SqlValue =
  | string
  | number
  | boolean
  | null
  | undefined
  | Date
  | Buffer;

export type SqlRow = Record<string, unknown>;

export type RunResult = {
  /** 对应 SQLite 的 changes()，用于乐观并发判断 */
  changes: number;
  lastInsertRowid: number;
};

export type PreparedStatement = {
  get(...params: SqlValue[]): Promise<SqlRow | undefined>;
  all(...params: SqlValue[]): Promise<SqlRow[]>;
  run(...params: SqlValue[]): Promise<RunResult>;
};

export type MysqlDb = {
  prepare(sql: string): PreparedStatement;
  exec(sql: string): Promise<void>;
};

type PoolConfig = {
  host: string;
  port: number;
  user: string;
  password: string;
  database: string;
  ssl?: { rejectUnauthorized: false };
};

/** 连接池配置。支持单个 MYSQL_URL，也可用 MYSQL_HOST 等逐项覆盖。 */
export function mysqlConfig(): PoolConfig {
  let fromUrl: Partial<PoolConfig> = {};
  const raw = process.env.MYSQL_URL?.trim() || process.env.DATABASE_URL?.trim();
  if (raw) {
    try {
      const url = new URL(raw);
      fromUrl = {
        host: url.hostname,
        port: Number(url.port) || 3306,
        user: url.username ? decodeURIComponent(url.username) : undefined,
        password: url.password ? decodeURIComponent(url.password) : undefined,
        database: url.pathname.replace(/^\/+/, "") || undefined,
      };
    } catch (error) {
      throw new Error(
        `MYSQL_URL 格式不正确（示例 mysql://admin:pass@host:3306/badminton）：${String(error)}`,
      );
    }
  }

  const config: PoolConfig = {
    host: process.env.MYSQL_HOST?.trim() || fromUrl.host || "127.0.0.1",
    port: Number(process.env.MYSQL_PORT) || fromUrl.port || 3306,
    user: process.env.MYSQL_USER?.trim() || fromUrl.user || "root",
    password: process.env.MYSQL_PASSWORD ?? fromUrl.password ?? "",
    database: process.env.MYSQL_DATABASE?.trim() || fromUrl.database || "badminton",
  };
  if (process.env.MYSQL_SSL === "1" || process.env.MYSQL_SSL === "true") {
    config.ssl = { rejectUnauthorized: false };
  }
  return config;
}

let pool: Pool | null = null;

export function getPool(): Pool {
  if (!pool) {
    const config = mysqlConfig();
    pool = mysql.createPool({
      ...config,
      waitForConnections: true,
      connectionLimit: 10,
      maxIdle: 5,
      idleTimeout: 60_000,
      enableKeepAlive: true,
      keepAliveInitialDelay: 10_000,
      charset: "utf8mb4",
      multipleStatements: false,
      dateStrings: true,
      supportBigNumbers: true,
      bigNumberStrings: true,
      connectTimeout: 10_000,
    });
  }
  return pool;
}

export async function closePool(): Promise<void> {
  if (pool) {
    const current = pool;
    pool = null;
    await current.end();
  }
}

/** 当前业务段独占的连接；锁外为 undefined。 */
const connectionStorage = new AsyncLocalStorage<PoolConnection>();
/** 标记已处于锁内，避免嵌套 withLock 自己等自己造成死锁。 */
const lockStorage = new AsyncLocalStorage<boolean>();

type QueryTarget = Pool | PoolConnection;

async function query(
  sql: string,
  params: SqlValue[],
): Promise<SqlRow[] | ResultSetHeader> {
  const target: QueryTarget = connectionStorage.getStore() ?? getPool();
  const [result] = await target.query(sql, params);
  if (Array.isArray(result)) return result as SqlRow[];
  return result as ResultSetHeader;
}

function statement(sql: string): PreparedStatement {
  return {
    async get(...params: SqlValue[]) {
      const rows = await query(sql, params);
      return Array.isArray(rows) ? rows[0] : undefined;
    },
    async all(...params: SqlValue[]) {
      const rows = await query(sql, params);
      return Array.isArray(rows) ? rows : [];
    },
    async run(...params: SqlValue[]) {
      const result = await query(sql, params);
      if (Array.isArray(result)) return { changes: 0, lastInsertRowid: 0 };
      return {
        changes: result.affectedRows ?? 0,
        lastInsertRowid: Number(result.insertId ?? 0),
      };
    },
  };
}

/**
 * 返回一个与 node:sqlite 同形状、但方法均为异步的数据库句柄。
 * 事务语句（BEGIN/COMMIT/ROLLBACK）只会作用在 withLock 绑定的连接上。
 */
export function getDb(): MysqlDb {
  return {
    prepare: statement,
    async exec(sql: string): Promise<void> {
      const command = sql.trim();
      const upper = command.toUpperCase();
      // SQLite 的 BEGIN IMMEDIATE 在 MySQL 里等价于直接开启事务。
      const translated =
        upper.startsWith("BEGIN IMMEDIATE") || upper === "BEGIN"
          ? "START TRANSACTION"
          : command;
      const target: QueryTarget = connectionStorage.getStore() ?? getPool();
      await target.query(translated);
    },
  };
}

let queue: Promise<unknown> = Promise.resolve();

/**
 * 串行执行一段业务，并在执行期间绑定一个专用连接。
 * 保留原 SQLite 实现「读-改-写不交错」的乐观并发语义。
 */
export function withLock<T>(fn: () => T | Promise<T>): Promise<T> {
  // 可重入：已经在同一段锁里就直接执行，复用当前事务连接。
  if (lockStorage.getStore()) {
    return Promise.resolve().then(() => fn());
  }

  const run = async (): Promise<T> => {
    const connection = await getPool().getConnection();
    try {
      return await connectionStorage.run(connection, () =>
        lockStorage.run(true, () => fn()),
      );
    } finally {
      connection.release();
    }
  };

  const result = queue.then(run, run);
  // 吞掉错误，避免后续排队被上一次失败影响。
  queue = result.then(
    () => undefined,
    () => undefined,
  );
  return result;
}
