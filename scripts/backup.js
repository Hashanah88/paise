/* ==========================================================================
   Paisa backup
   Makes a consistent snapshot of the live database without stopping the
   server, verifies it, and prunes old copies.

   Usage:
     node scripts/backup.js [outputDir]
   Environment:
     PAISA_DB           database file (default server/data/paisa.db)
     PAISA_BACKUP_KEEP  how many snapshots to keep (default 14, 0 = keep all)
   ========================================================================== */

"use strict";

const fs = require("node:fs");
const path = require("node:path");
const { DatabaseSync } = require("node:sqlite");

const ROOT = path.join(__dirname, "..");
const DB_FILE = process.env.PAISA_DB || path.join(ROOT, "server", "data", "paisa.db");
const OUT_DIR = path.resolve(process.argv[2] || path.join(ROOT, "backups"));
const KEEP = Number.isFinite(Number(process.env.PAISA_BACKUP_KEEP))
  ? Number(process.env.PAISA_BACKUP_KEEP)
  : 14;

function stamp() {
  return new Date().toISOString().replace(/[:.]/g, "-").replace("T", "_").slice(0, 23);
}

function fail(message) {
  console.error("backup: " + message);
  process.exit(1);
}

if (!fs.existsSync(DB_FILE)) fail(`database not found at ${DB_FILE}`);
fs.mkdirSync(OUT_DIR, { recursive: true });

// Never overwrite an existing snapshot, even if two runs share a millisecond.
let target = path.join(OUT_DIR, `paisa-${stamp()}.db`);
let suffix = 2;
while (fs.existsSync(target)) {
  target = path.join(OUT_DIR, `paisa-${stamp()}-${suffix++}.db`);
}

// VACUUM INTO writes a compacted, transactionally consistent copy and does not
// block readers on the live database.
let source;
try {
  source = new DatabaseSync(DB_FILE);
  source.exec(`VACUUM INTO '${target.replace(/'/g, "''")}'`);
} catch (err) {
  fail("could not snapshot the database — " + err.message);
} finally {
  try {
    source && source.close();
  } catch (e) {}
}

// Verify the copy opens, is internally consistent, and has the expected tables.
const check = new DatabaseSync(target, { readOnly: true });
let integrity;
let counts;
try {
  integrity = check.prepare("PRAGMA integrity_check").get();
  counts = {};
  for (const table of ["users", "accounts", "transactions", "bills", "goals"]) {
    try {
      counts[table] = check.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get().n;
    } catch (e) {
      counts[table] = "missing";
    }
  }
} finally {
  check.close();
}

const verdict = integrity && Object.values(integrity)[0];
if (verdict !== "ok") {
  fs.rmSync(target, { force: true });
  fail("snapshot failed its integrity check: " + verdict);
}

// Prune the oldest snapshots, newest first.
let pruned = 0;
if (KEEP > 0) {
  const files = fs
    .readdirSync(OUT_DIR)
    .filter((f) => /^paisa-.*\.db$/.test(f))
    .map((f) => ({ f, at: fs.statSync(path.join(OUT_DIR, f)).mtimeMs }))
    .sort((a, b) => b.at - a.at);

  for (const old of files.slice(KEEP)) {
    fs.rmSync(path.join(OUT_DIR, old.f), { force: true });
    pruned++;
  }
}

const size = fs.statSync(target).size;
console.log(
  JSON.stringify({
    at: new Date().toISOString(),
    event: "backup",
    file: target,
    bytes: size,
    integrity: verdict,
    rows: counts,
    pruned,
    keep: KEEP,
  })
);
