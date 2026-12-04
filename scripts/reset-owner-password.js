import { realpathSync } from "node:fs";
import { randomBytes, scryptSync } from "node:crypto";
import { createInterface } from "node:readline/promises";
import { Writable } from "node:stream";
import { DatabaseSync } from "node:sqlite";

// Run on the host with its database path as the sole argument.
async function resetOwner() {
  if (!process.stdin.isTTY || !process.stdout.isTTY || process.argv.length !== 3)
    throw new Error("Run node scripts/reset-owner-password.js <database-path> in a host terminal.");
  const filename = realpathSync(process.argv[2]);
  const db = new DatabaseSync(filename);
  const silent = new Writable({ write(_chunk, _encoding, done) { done(); } });
  const terminal = createInterface({ input: process.stdin, output: silent, terminal: true, historySize: 0 });
  try {
    const owner = db.prepare("SELECT id, username FROM users WHERE collector=1").get();
    if (!owner) throw new Error("This database has no installation owner.");
    console.log(`Reset password for ${owner.username}\nDatabase: ${filename}\nExisting sessions for this account will be signed out.`);
    while (true) {
      process.stdout.write("New password (12–200 characters, typing is hidden): ");
      const password = await terminal.question("");
      console.log();
      if (password.length < 12 || password.length > 200) continue;
      process.stdout.write("Confirm new password: ");
      const confirmation = await terminal.question("");
      console.log();
      if (confirmation !== password) {
        console.log("Passwords did not match. Try again.");
        continue;
      }
      const salt = randomBytes(16).toString("hex");
      const hash = scryptSync(password, salt, 64).toString("hex");
      db.exec("PRAGMA busy_timeout=5000; BEGIN IMMEDIATE");
      try {
        const changed = db.prepare("UPDATE users SET password_hash=? WHERE id=? AND collector=1")
          .run(`${salt}:${hash}`, owner.id);
        if (changed.changes !== 1) throw new Error("The owner account changed. Reopen the recovery tool.");
        db.prepare("DELETE FROM sessions WHERE user_id=?").run(owner.id);
        db.exec("COMMIT");
      } catch (error) {
        db.exec("ROLLBACK");
        throw error;
      }
      console.log(`Password updated. Sign in as ${owner.username}.`);
      return;
    }
  } finally {
    terminal.close();
    db.close();
  }
}

resetOwner().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
