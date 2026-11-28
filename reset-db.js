const mysql = require('mysql2/promise');
const fs = require('fs');
const path = require('path');

function loadEnv() {
  const p = path.join(__dirname, '.env');
  if (!fs.existsSync(p)) return;
  for (const line of fs.readFileSync(p, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^['"]|['"]$/g, '');
  }
}
loadEnv();
const dbName = process.env.DB_NAME || 'movixzone';
(async()=>{
  const conn = await mysql.createConnection({
    host: process.env.DB_HOST || 'localhost',
    port: Number(process.env.DB_PORT) || 3306,
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD || ''
  });
  const safe = dbName.replace(/`/g,'``');
  await conn.query(`DROP DATABASE IF EXISTS \`${safe}\``);
  await conn.query(`CREATE DATABASE \`${safe}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
  await conn.end();
  console.log(`MovixZone database '${dbName}' was reset successfully.`);
})().catch(err=>{ console.error('Could not reset MovixZone database:', err.message); process.exit(1); });
