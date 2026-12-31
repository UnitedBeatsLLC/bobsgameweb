/**
 * Stage 0 persistence — SQLite via Node's built-in node:sqlite.
 *
 * One database file holds accounts, sessions, auth tokens, houses,
 * house memberships, the house operation log, and profile claims.
 * Path: BG_DB_PATH env, else server-data/bobsgame.sqlite (the same
 * server-data discipline as the LanceDB store). Zero new
 * dependencies; the schema is plain SQL with a Postgres migration
 * path (no SQLite-only types beyond INTEGER/TEXT/JSON-as-TEXT).
 */
import fs from "fs";
import path from "path";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export function resolveDbPath() {
	if (process.env.BG_DB_PATH) return process.env.BG_DB_PATH;
	return path.resolve(__dirname, "..", "server-data", "bobsgame.sqlite");
}

export function openDb(dbPath = resolveDbPath()) {
	if (dbPath !== ":memory:") {
		fs.mkdirSync(path.dirname(dbPath), { recursive: true });
	}
	const db = new DatabaseSync(dbPath);
	db.exec("PRAGMA journal_mode = WAL;");
	db.exec("PRAGMA foreign_keys = ON;");
	db.exec(`
CREATE TABLE IF NOT EXISTS accounts (
  id TEXT PRIMARY KEY,
  email TEXT UNIQUE,
  username TEXT UNIQUE,
  password_hash TEXT,
  google_sub TEXT UNIQUE,
  display_name TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  account_id TEXT NOT NULL REFERENCES accounts(id),
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS auth_tokens (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL,
  account_id TEXT,
  kind TEXT NOT NULL,
  token_hash TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  used_at INTEGER
);
CREATE TABLE IF NOT EXISTS houses (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL REFERENCES accounts(id),
  template_id TEXT NOT NULL,
  name TEXT NOT NULL DEFAULT '',
  revision INTEGER NOT NULL DEFAULT 0,
  snapshot_json TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS house_members (
  house_id TEXT NOT NULL REFERENCES houses(id),
  account_id TEXT NOT NULL REFERENCES accounts(id),
  role TEXT NOT NULL,
  PRIMARY KEY (house_id, account_id)
);
CREATE TABLE IF NOT EXISTS house_ops (
  seq INTEGER PRIMARY KEY AUTOINCREMENT,
  house_id TEXT NOT NULL REFERENCES houses(id),
  actor_id TEXT NOT NULL,
  base_revision INTEGER NOT NULL,
  revision INTEGER NOT NULL,
  op_json TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_house_ops_house ON house_ops(house_id, seq);
CREATE TABLE IF NOT EXISTS profile_claims (
  profile_id TEXT PRIMARY KEY,
  account_id TEXT NOT NULL REFERENCES accounts(id),
  claimed_at INTEGER NOT NULL
);
`);
	return db;
}
