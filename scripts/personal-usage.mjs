import http from "node:http";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { randomBytes } from "node:crypto";
import { appConfig } from "../server/config.js";
import { getDb } from "../server/db.js";
import { runHistoricalIngest } from "../server/importer.js";

const folder = path.join(process.env.LOCALAPPDATA || path.join(os.homedir(), ".local", "share"), "codex-personal-usage");
mkdirSync(folder, { recursive: true, mode: 0o700 });
appConfig.dbPath = path.join(folder, "usage.sqlite");
const keyFile = path.join(folder, "browser.key");
try {
  writeFileSync(keyFile, randomBytes(32).toString("hex"), { flag: "wx", mode: 0o600 });
} catch (error) {
  if (error.code !== "EEXIST") throw error;
}
const browserKey = readFileSync(keyFile, "utf8");
if (!/^[a-f0-9]{64}$/.test(browserKey)) throw new Error("The local browser key is damaged.");
let setup = randomBytes(24).toString("hex");
const origin = "http://127.0.0.1:4320";
let status = "Starting the first scan…";
let lastSync = "";
const db = getDb();

async function collect() {
  try {
    if (!existsSync(path.join(appConfig.codexHome, "sessions"))) {
      status = "No Codex sessions folder yet. Run a Codex task here or set CODEX_HOME, then restart.";
    } else {
      const result = await runHistoricalIngest();
      if (result.status === "completed") {
        lastSync = new Date().toLocaleTimeString();
        status = result.invalidLines ? "Some session records could not be read." : "Monitoring this laptop";
      } else {
        status = "Scan incomplete. Check session folder access. Retrying in one minute.";
      }
    }
  } catch {
    status = "Could not update the local database. Retrying in one minute.";
  } finally {
    setTimeout(collect, 60_000);
  }
}
const daily = db.prepare(`SELECT date(occurred_at,'localtime') AS day, count(*) AS events,
  sum(input_tokens) AS input, sum(output_tokens) AS output, sum(cached_input_tokens) AS cached
  FROM turns WHERE occurred_at >= strftime('%Y-%m-%dT%H:%M:%fZ','now','localtime','start of day','-29 days','utc')
  GROUP BY day ORDER BY day DESC`);
const fmt = new Intl.NumberFormat();
function dashboard() {
  const rows = daily.all();
  const sum = rows.reduce((n, row) => n + row.input + row.output, 0);
  return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="refresh" content="30"><title>My Codex usage</title>
  <style>body{font:1rem/1.5 system-ui;color:#20382e;background:#f6f8f5;margin:3rem auto;padding:0 1rem;max-width:58rem}h1{line-height:1.1}h2{margin-top:2rem}small{color:#476354}.table{overflow-x:auto}table{width:100%;border-collapse:collapse;font-variant-numeric:tabular-nums}th,td{text-align:right;padding:.6rem;border-bottom:1px solid #cbd5cc}th:first-child,td:first-child{text-align:left}</style>
  <main><h1>My Codex usage</h1><p>${status}${lastSync ? " · Last successful scan " + lastSync : ""}</p>
  <h2>Last 30 days</h2><p><strong>${fmt.format(sum)} tokens</strong> · Input plus output</p>
  ${rows.length ? `<div class="table"><table><thead><tr><th>Date</th><th>Input</th><th>Cached input</th><th>Output</th><th>Usage events</th></tr></thead><tbody>
  ${rows.map(r => `<tr><th scope="row">${r.day}</th><td>${fmt.format(r.input)}</td><td>${fmt.format(r.cached)}</td><td>${fmt.format(r.output)}</td><td>${fmt.format(r.events)}</td></tr>`).join("")}</tbody></table></div><small>Dates use this laptop’s time zone. Cached input is included in input.</small>` : "<p>No usage recorded in this period. Run a Codex task on this laptop and leave the monitor running.</p>"}</main></html>`;
}
const server = http.createServer((req, res) => {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Referrer-Policy", "no-referrer");
  res.setHeader("Content-Security-Policy", "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'");
  res.setHeader("X-Content-Type-Options", "nosniff");
  if (req.headers.host !== "127.0.0.1:4320" || req.method !== "GET") {
    res.writeHead(403).end();
  } else if (setup && req.url === "/connect/" + setup) {
    setup = null;
    res.writeHead(303, { Location: "/", "Set-Cookie": `personal_usage=${browserKey}; Path=/; HttpOnly; SameSite=Lax; Max-Age=31536000` }).end();
  } else if (req.url !== "/") {
    res.writeHead(404).end();
  } else if (!(req.headers.cookie || "").split(/;\s*/).includes("personal_usage=" + browserKey)) {
    res.writeHead(403, { "Content-Type": "text/html; charset=utf-8" }).end('<p><a href="/">Continue to my dashboard</a></p><p>First visit? Open the private setup link from your monitor terminal. Restart the monitor to get a fresh link.</p>');
  } else {
    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" }).end(dashboard());
  }
});
server.on("error", error => {
  console.error(error.code === "EADDRINUSE" ? "Port 4320 is already in use. If your personal monitor is running, open " + origin : error.message);
  process.exitCode = 1;
});
server.listen(4320, "127.0.0.1", () => {
  console.log("Open this private setup link on this laptop:\n" + origin + "/connect/" + setup + "\nLeave this process running. Press Ctrl+C to stop.");
  void collect();
});
