// Usage:  node make-admin.js you@example.com
// Makes an existing account an admin (so it can open /admin).
const { initDb, getPool } = require("./config/db");

const email = String(process.argv[2] || "").trim().toLowerCase();
if (!email) {
  console.log("Usage: node make-admin.js you@example.com");
  process.exit(1);
}

initDb()
  .then(async () => {
    const [r] = await getPool().query("UPDATE users SET role = 'admin' WHERE email = ?", [email]);
    console.log(r.affectedRows ? `Done. ${email} is now an admin.` : `No account found with email ${email}. Sign up first.`);
    process.exit(0);
  })
  .catch((err) => {
    console.error("Could not connect to MySQL:", err.code || err.message, "(is MySQL started in XAMPP?)");
    process.exit(1);
  });
