#!/usr/bin/env node
// Kelola akun panel dari CLI — belum ada UI kelola pengguna.
// Pakai node bawaan panel: PATH=/opt/node/bin:$PATH
//
//   node scripts/user.mjs add <user> <password> [owner|member] [nama tampilan…]
//   node scripts/user.mjs passwd <user> <password>
//   node scripts/user.mjs list
//   node scripts/user.mjs grant <user> <server_id> [operator|viewer]
//   node scripts/user.mjs revoke <user> <server_id>
//   node scripts/user.mjs own <server_id> <user|->       (pemilik server; '-' = kosongkan)
//   node scripts/user.mjs own list
//   node scripts/user.mjs sessions <user>               (cabut semua sesi user itu)

import { DatabaseSync } from "node:sqlite";
import { randomBytes, scryptSync } from "node:crypto";
import path from "node:path";

const DATA_DIR = process.env.MC_DATA_DIR ?? path.join(process.cwd(), "data");
const db = new DatabaseSync(path.join(DATA_DIR, "mc-dash.db"));

const hash = (pw) => {
  const salt = randomBytes(16);
  return `scrypt$${salt.toString("hex")}$${scryptSync(pw, salt, 32).toString("hex")}`;
};
const now = () => new Date().toISOString();
const user = (u) => db.prepare("SELECT * FROM users WHERE username = ?").get(u.toLowerCase());
const die = (m) => { console.error(`✗ ${m}`); process.exit(1); };
const checkPw = (pw) => {
  if (!pw || pw.length < 6) die("password minimal 6 karakter");
  return pw;
};

const [cmd, a, b, c, ...rest] = process.argv.slice(2);

switch (cmd) {
  case "add": {
    if (!a || !b) die("butuh <user> <password>");
    const role = c === "owner" ? "owner" : "member";
    const name = rest.join(" ").trim() || a;
    db.prepare(
      `INSERT INTO users (username, name, pass_hash, role, created_at) VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(username) DO UPDATE SET name = excluded.name, pass_hash = excluded.pass_hash, role = excluded.role`,
    ).run(a.toLowerCase(), name, hash(checkPw(b)), role, now());
    console.log(`✓ ${a} (${role}) — ${name}`);
    break;
  }
  case "passwd": {
    if (!a || !b) die("butuh <user> <password>");
    const r = db.prepare("UPDATE users SET pass_hash = ? WHERE username = ?").run(hash(checkPw(b)), a.toLowerCase());
    if (!Number(r.changes)) die(`user tidak ada: ${a}`);
    console.log(`✓ password ${a} diganti`);
    break;
  }
  case "email": {
    if (!a || !b) die("butuh <user> <email>");
    if (!b.includes("@")) die("format email tidak valid");
    const r = db.prepare("UPDATE users SET email = ? WHERE username = ?").run(b.toLowerCase(), a.toLowerCase());
    if (!Number(r.changes)) die(`user tidak ada: ${a}`);
    console.log(`✓ email ${a} → ${b.toLowerCase()}`);
    break;
  }
  case "list": {
    const rows = db.prepare("SELECT id, username, name, role, email, created_at FROM users ORDER BY role, username").all();
    if (!rows.length) console.log("(belum ada akun)");
    for (const r of rows) {
      const g = db.prepare("SELECT server_id, role FROM grants WHERE user_id = ?").all(r.id);
      const grants = g.length ? g.map((x) => `${x.server_id}:${x.role}`).join(", ") : "—";
      console.log(`${r.username.padEnd(14)} ${r.role.padEnd(7)} ${r.name.padEnd(18)} akses: ${grants}`);
    }
    break;
  }
  case "grant": {
    if (!a || !b) die("butuh <user> <server_id> [operator|viewer]");
    const u = user(a);
    if (!u) die(`user tidak ada: ${a}`);
    const role = c === "operator" ? "operator" : "viewer";
    db.prepare(
      `INSERT INTO grants (user_id, server_id, role) VALUES (?, ?, ?)
       ON CONFLICT(user_id, server_id) DO UPDATE SET role = excluded.role`,
    ).run(u.id, b, role);
    console.log(`✓ ${a} → ${b} (${role})`);
    break;
  }
  case "revoke": {
    if (!a || !b) die("butuh <user> <server_id>");
    const u = user(a);
    if (!u) die(`user tidak ada: ${a}`);
    const r = db.prepare("DELETE FROM grants WHERE user_id = ? AND server_id = ?").run(u.id, b);
    console.log(Number(r.changes) ? `✓ akses ${a} → ${b} dicabut` : "tidak ada grant itu");
    break;
  }
  case "own": {
    if (!a) die("butuh <server_id> <user|-> atau 'list'");
    if (a === "list") {
      const rows = db.prepare(
        "SELECT s.id, s.name, COALESCE(u.username,'—') AS owner FROM servers s LEFT JOIN users u ON u.id = s.owner_id ORDER BY s.name",
      ).all();
      if (!rows.length) console.log("(belum ada server)");
      for (const r of rows) console.log(`${r.id.padEnd(16)} ${r.name.padEnd(18)} pemilik: ${r.owner}`);
      break;
    }
    let uid = null;
    if (b && b !== "-") {
      const u = user(b);
      if (!u) die(`user tidak ada: ${b}`);
      uid = u.id;
    }
    const r = db.prepare("UPDATE servers SET owner_id = ? WHERE id = ?").run(uid, a);
    if (!Number(r.changes)) die(`server tidak ada: ${a}`);
    console.log(uid ? `✓ ${a} → milik ${b}` : `✓ ${a} → tanpa pemilik`);
    break;
  }
  case "sessions": {
    if (!a) die("butuh <user>");
    const u = user(a);
    if (!u) die(`user tidak ada: ${a}`);
    const r = db.prepare("DELETE FROM sessions WHERE user_id = ?").run(u.id);
    console.log(`✓ ${Number(r.changes)} sesi ${a} dicabut`);
    break;
  }
  default:
    console.log(`pakai:
  node scripts/user.mjs add <user> <password> [owner|member] [nama…]
  node scripts/user.mjs passwd <user> <password>
  node scripts/user.mjs list
  node scripts/user.mjs grant <user> <server_id> [operator|viewer]
  node scripts/user.mjs revoke <user> <server_id>
  node scripts/user.mjs own <server_id> <user|-> | own list
  node scripts/user.mjs sessions <user>`);
}
