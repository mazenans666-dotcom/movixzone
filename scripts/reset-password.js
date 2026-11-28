/*
 * Reset a user's password from the command line.
 *
 *   node scripts/reset-password.js mazenans666@gmail.com "NewStrongPass123"
 *
 * Useful when the admin password is lost. The account keeps its role, and all
 * of its old sessions are deleted so any leaked login stops working.
 */
const path = require("path");
try { process.loadEnvFile(path.join(__dirname, "..", ".env")); } catch {}

const crypto = require("crypto");
const { initDb, getPool } = require("../config/db");

(async () => {
  const [email, password] = process.argv.slice(2);
  if (!email || !password) {
    console.log('Usage: node scripts/reset-password.js <email> "<new-password>"');
    process.exit(1);
  }
  if (password.length < 8) {
    console.log("The new password must be at least 8 characters.");
    process.exit(1);
  }

  await initDb();
  const db = getPool();
  const salt = crypto.randomBytes(16).toString("hex");
  const hash = crypto.scryptSync(password, salt, 64).toString("hex");
  const [result] = await db.query(
    "UPDATE users SET password_salt = ?, password_hash = ? WHERE email = ?",
    [salt, hash, email.trim().toLowerCase()]
  );
  if (!result.affectedRows) {
    console.log("No account found with that email.");
    process.exit(1);
  }
  await db.query(
    "DELETE FROM sessions WHERE user_id IN (SELECT id FROM users WHERE email = ?)",
    [email.trim().toLowerCase()]
  );
  console.log("Password updated. All old sessions were signed out.");
  process.exit(0);
})().catch((err) => {
  console.error("Reset failed:", err.message);
  process.exit(1);
});
