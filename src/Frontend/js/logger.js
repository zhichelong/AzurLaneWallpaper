export class Logger {
  constructor(limit = 80) {
    this.limit = limit;
    this.entries = [];
    this.listeners = new Set();
  }

  log(level, message, data = null) {
    const entry = {
      at: new Date().toISOString(),
      level,
      message: String(message),
      data
    };
    this.entries.push(entry);
    if (this.entries.length > this.limit) this.entries.splice(0, this.entries.length - this.limit);
    for (const listener of this.listeners) {
      try { listener(entry); } catch (_) {}
    }
    const line = `[${entry.at.slice(11, 19)}] ${level.toUpperCase()} ${entry.message}`;
    if (level === "error") console.error(line, data || "");
    else if (level === "warn") console.warn(line, data || "");
    else console.log(line, data || "");
    return entry;
  }

  info(message, data) { return this.log("info", message, data); }
  ok(message, data) { return this.log("ok", message, data); }
  warn(message, data) { return this.log("warn", message, data); }
  error(message, data) { return this.log("error", message, data); }

  subscribe(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  export() {
    return this.entries.map((e) => ({
      at: e.at,
      level: e.level,
      message: e.message,
      data: e.data
    }));
  }
}
