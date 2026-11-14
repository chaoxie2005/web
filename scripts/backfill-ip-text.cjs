const { DatabaseSync } = require("node:sqlite");
const { createLoader } = require("./load-ts.cjs");

const loadTs = createLoader();
const { resolveIpLocationDetail } = loadTs("lib/ip-location.ts");
const db = new DatabaseSync(process.argv[2] ?? ".data/badminton.db");
db.exec("PRAGMA busy_timeout = 5000");

for (const table of ["thread_ip_records", "comment_ip_records"]) {
  const rows = db.prepare(`SELECT rowid AS rid, ip FROM ${table}`).all();
  let resolved = 0;
  for (const row of rows) {
    const detail = resolveIpLocationDetail(row.ip) ?? "";
    db.prepare(`UPDATE ${table} SET ip_text = ? WHERE rowid = ?`).run(
      detail,
      row.rid,
    );
    if (detail) resolved += 1;
  }
  console.log(
    table,
    "rows:",
    rows.length,
    "resolved:",
    resolved,
    "samples:",
    db
      .prepare(`SELECT ip_text FROM ${table} WHERE ip_text <> '' LIMIT 3`)
      .all()
      .map((row) => row.ip_text),
  );
}

console.log("checkpoint:", db.prepare("PRAGMA wal_checkpoint(TRUNCATE)").all());
db.close();
