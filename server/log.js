/* ==========================================================================
   Paisa server — structured operational logging
   One JSON object per line, so a log shipper or `journalctl` can parse it.
   Never pass passwords, tokens, or request bodies to these helpers.
   ========================================================================== */

"use strict";

const LEVELS = { debug: 10, info: 20, warn: 30, error: 40 };
const THRESHOLD = LEVELS[String(process.env.PAISA_LOG_LEVEL || "info").toLowerCase()] || LEVELS.info;

const enabled = (level) => LEVELS[level] >= THRESHOLD;

function emit(level, event, fields) {
  if (!enabled(level)) return;
  const line = JSON.stringify({
    at: new Date().toISOString(),
    level,
    event,
    ...fields,
  });
  if (level === "error") console.error(line);
  else if (level === "warn") console.warn(line);
  else console.log(line);
}

const log = {
  debug: (event, fields) => emit("debug", event, fields),
  info: (event, fields) => emit("info", event, fields),
  warn: (event, fields) => emit("warn", event, fields),
  error: (event, fields) => emit("error", event, fields),

  /** Serialise an error without leaking anything beyond type and message. */
  err(err) {
    if (!err) return { message: "unknown" };
    return {
      name: err.name || "Error",
      message: String(err.message || err).slice(0, 300),
      status: err.status || 500,
      ...(err.status && err.status < 500 ? {} : { stack: String(err.stack || "").split("\n").slice(0, 4).join(" | ") }),
    };
  },
};

module.exports = log;
