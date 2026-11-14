/* 回填 IP 详细属地文本（MySQL 版）。用法：node scripts/backfill-ip-text.cjs */
const mysql = require("mysql2/promise");
const { createLoader } = require("./load-ts.cjs");

const loadTs = createLoader();
const { resolveIpLocationDetail } = loadTs("lib/ip-location.ts");
const { mysqlConfig } = loadTs("lib/mysql.ts");

async function main() {
  const connection = await mysql.createConnection(mysqlConfig());
  const tables = {
    thread_ip_records: "thread_id",
    comment_ip_records: "comment_id",
  };

  for (const [table, primaryKey] of Object.entries(tables)) {
    const [rows] = await connection.query(
      `SELECT ${primaryKey} AS pk, ip FROM ${table}`,
    );
    let resolved = 0;
    for (const row of rows) {
      const detail = resolveIpLocationDetail(row.ip) ?? "";
      await connection.query(
        `UPDATE ${table} SET ip_text = ? WHERE ${primaryKey} = ?`,
        [detail, row.pk],
      );
      if (detail) resolved += 1;
    }
    const [samples] = await connection.query(
      `SELECT ip_text FROM ${table} WHERE ip_text <> '' LIMIT 3`,
    );
    console.log(
      table,
      "rows:",
      rows.length,
      "resolved:",
      resolved,
      "samples:",
      samples.map((row) => row.ip_text),
    );
  }

  await connection.end();
}

main().catch((error) => {
  console.error("回填失败:", error.message);
  process.exitCode = 1;
});
