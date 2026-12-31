/**
 * Stage 0 houses — per-account persistent houses (Robert's Dec 20,
 * 2026 directive: in-game, multiplayer, indefinite editing, cloud
 * save to the player's account; R2 public visiting / invite-only
 * editing; R3 GENERIC1 template; R4 live direct editing; R5 the
 * place persists and members enter while the owner is offline).
 *
 * A house is a document: { houseId, ownerId, templateId, revision,
 * tileOverrides, placedEntities, settings } plus an append-only,
 * server-sequenced operation log. Every write is an op applied to
 * the snapshot in the same transaction that appends it, gated on
 * the caller's base revision (optimistic concurrency — a stale
 * writer gets 409 + the current revision, never a silent clobber).
 *
 * There is NO furniture or entity cap: Robert's word was
 * "indefinitely," and the old HousingSystem caps (20/50/150) do not
 * apply to account houses.
 *
 * Roles are enforced here, server-side: owner > editor > visitor.
 * Reads are public (R2); writes require owner/editor membership;
 * membership changes are owner-only.
 */
import crypto from "crypto";

export const ROLES = ["owner", "editor", "visitor"];
const WRITE_ROLES = new Set(["owner", "editor"]);

export function emptyHouseDocument(houseId, ownerId, templateId) {
	return {
		houseId,
		ownerId,
		templateId,
		revision: 0,
		tileOverrides: {}, // "layer:x,y" -> tile record
		placedEntities: [], // { id, itemId, x, y, rotation, ... }
		settings: {}, // house settings (name lives on the row too)
	};
}

export function createHouse(db, ownerId, { templateId = "GENERIC1", name = "" } = {}) {
	const id = `house_${crypto.randomUUID()}`;
	const doc = emptyHouseDocument(id, ownerId, templateId);
	const now = Date.now();
	db.prepare(
		"INSERT INTO houses (id, owner_id, template_id, name, revision, snapshot_json, created_at, updated_at) VALUES (?, ?, ?, ?, 0, ?, ?, ?)",
	).run(id, ownerId, templateId, name, JSON.stringify(doc), now, now);
	db.prepare(
		"INSERT INTO house_members (house_id, account_id, role) VALUES (?, ?, 'owner')",
	).run(id, ownerId);
	return getHouse(db, id);
}

export function getHouseRow(db, houseId) {
	return db.prepare("SELECT * FROM houses WHERE id = ?").get(houseId);
}

export function getHouse(db, houseId) {
	const row = getHouseRow(db, houseId);
	if (!row) return null;
	const doc = JSON.parse(row.snapshot_json);
	doc.name = row.name;
	doc.createdAt = row.created_at;
	doc.updatedAt = row.updated_at;
	return doc;
}

export function listHousesForAccount(db, accountId) {
	const rows = db
		.prepare(
			`SELECT h.*, m.role FROM houses h
			 JOIN house_members m ON m.house_id = h.id
			 WHERE m.account_id = ? ORDER BY h.created_at`,
		)
		.all(accountId);
	return rows.map((r) => ({
		id: r.id,
		ownerId: r.owner_id,
		templateId: r.template_id,
		name: r.name,
		revision: r.revision,
		role: r.role,
		updatedAt: r.updated_at,
	}));
}

export function roleFor(db, houseId, accountId) {
	if (!accountId) return null;
	const row = db
		.prepare("SELECT role FROM house_members WHERE house_id = ? AND account_id = ?")
		.get(houseId, accountId);
	return row ? row.role : null;
}

export const canRead = (_role) => true; // R2: public visiting
export const canWrite = (role) => WRITE_ROLES.has(role || "");

export function setMember(db, houseId, accountId, role) {
	if (!ROLES.includes(role) || role === "owner") {
		throw new Error("role must be editor or visitor");
	}
	db.prepare(
		`INSERT INTO house_members (house_id, account_id, role) VALUES (?, ?, ?)
		 ON CONFLICT(house_id, account_id) DO UPDATE SET role = excluded.role`,
	).run(houseId, accountId, role);
}

export function removeMember(db, houseId, accountId) {
	const house = getHouseRow(db, houseId);
	if (house && house.owner_id === accountId) {
		throw new Error("the owner's membership cannot be removed");
	}
	db.prepare("DELETE FROM house_members WHERE house_id = ? AND account_id = ?").run(houseId, accountId);
}

export function listMembers(db, houseId) {
	return db
		.prepare(
			`SELECT m.account_id AS accountId, m.role, a.username, a.email, a.display_name AS displayName
			 FROM house_members m JOIN accounts a ON a.id = m.account_id
			 WHERE m.house_id = ? ORDER BY m.role, a.display_name`,
		)
		.all(houseId);
}

// ---------- the op log ----------

const OP_KINDS = new Set([
	"tile.set",
	"tile.clear",
	"furniture.place",
	"furniture.move",
	"furniture.remove",
	"settings.set",
]);

export function validateOp(op) {
	if (!op || typeof op !== "object") return "op must be an object";
	if (!OP_KINDS.has(op.kind)) return `unknown op kind: ${op.kind}`;
	if (op.kind === "tile.set" || op.kind === "tile.clear") {
		if (!Number.isInteger(op.x) || !Number.isInteger(op.y)) return "tile ops need integer x/y";
		if (op.kind === "tile.set" && op.tile === undefined) return "tile.set needs a tile";
	}
	if (op.kind === "furniture.place") {
		if (!op.entity || typeof op.entity !== "object" || !op.entity.id || !op.entity.itemId)
			return "furniture.place needs entity {id, itemId, x, y, rotation}";
	}
	if (op.kind === "furniture.move") {
		if (!op.entityId || !Number.isFinite(op.x) || !Number.isFinite(op.y))
			return "furniture.move needs entityId, x, y";
	}
	if (op.kind === "furniture.remove") {
		if (!op.entityId) return "furniture.remove needs entityId";
	}
	if (op.kind === "settings.set") {
		if (typeof op.key !== "string" || op.key.length === 0) return "settings.set needs a key";
	}
	return null;
}

/** Apply one validated op to a house document (pure). */
export function applyOp(doc, op) {
	switch (op.kind) {
		case "tile.set":
			doc.tileOverrides[`${op.layer || "base"}:${op.x},${op.y}`] = op.tile;
			break;
		case "tile.clear":
			delete doc.tileOverrides[`${op.layer || "base"}:${op.x},${op.y}`];
			break;
		case "furniture.place": {
			const i = doc.placedEntities.findIndex((e) => e.id === op.entity.id);
			if (i >= 0) doc.placedEntities[i] = op.entity;
			else doc.placedEntities.push(op.entity);
			break;
		}
		case "furniture.move": {
			const e = doc.placedEntities.find((en) => en.id === op.entityId);
			if (e) {
				e.x = op.x;
				e.y = op.y;
				if (Number.isFinite(op.rotation)) e.rotation = op.rotation;
			}
			break;
		}
		case "furniture.remove":
			doc.placedEntities = doc.placedEntities.filter((e) => e.id !== op.entityId);
			break;
		case "settings.set":
			doc.settings[op.key] = op.value;
			break;
	}
	return doc;
}

/**
 * Append ops atomically: revision gate -> append each op with its
 * server sequence -> apply to the snapshot -> bump revision.
 * Returns { ok, revision, seqs } or { ok:false, error, status }.
 */
export function appendOps(db, houseId, actorId, baseRevision, ops) {
	if (!Array.isArray(ops) || ops.length === 0) {
		return { ok: false, status: 400, error: "ops must be a non-empty array" };
	}
	for (const op of ops) {
		const err = validateOp(op);
		if (err) return { ok: false, status: 400, error: err };
	}
	const role = roleFor(db, houseId, actorId);
	if (!canWrite(role)) {
		return { ok: false, status: 403, error: "editing requires owner or editor membership (R2)" };
	}
	const row = getHouseRow(db, houseId);
	if (!row) return { ok: false, status: 404, error: "house not found" };
	if (baseRevision !== row.revision) {
		return {
			ok: false,
			status: 409,
			error: "revision conflict",
			currentRevision: row.revision,
		};
	}
	const doc = JSON.parse(row.snapshot_json);
	const seqs = [];
	let revision = row.revision;
	const now = Date.now();
	const insert = db.prepare(
		"INSERT INTO house_ops (house_id, actor_id, base_revision, revision, op_json, created_at) VALUES (?, ?, ?, ?, ?, ?)",
	);
	db.exec("BEGIN IMMEDIATE");
	try {
		for (const op of ops) {
			revision += 1;
			applyOp(doc, op);
			const info = insert.run(houseId, actorId, revision - 1, revision, JSON.stringify(op), now);
			seqs.push(Number(info.lastInsertRowid));
		}
		doc.revision = revision;
		db.prepare("UPDATE houses SET revision = ?, snapshot_json = ?, updated_at = ? WHERE id = ?")
			.run(revision, JSON.stringify(doc), now, houseId);
		db.exec("COMMIT");
	} catch (e) {
		db.exec("ROLLBACK");
		throw e;
	}
	return { ok: true, revision, seqs };
}

export function opsSince(db, houseId, sinceSeq = 0, limit = 500) {
	return db
		.prepare(
			"SELECT seq, actor_id AS actorId, base_revision AS baseRevision, revision, op_json AS opJson, created_at AS createdAt FROM house_ops WHERE house_id = ? AND seq > ? ORDER BY seq LIMIT ?",
		)
		.all(houseId, sinceSeq, limit)
		.map((r) => ({ ...r, op: JSON.parse(r.opJson), opJson: undefined }));
}

// ---------- legacy profile claim ----------

/**
 * One-time claim of a browser's legacy profileId by an account
 * (Stage 0 bridge from the profileId world). A profileId can be
 * claimed exactly once, by exactly one account.
 */
export function claimProfile(db, accountId, profileId) {
	const existing = db
		.prepare("SELECT * FROM profile_claims WHERE profile_id = ?")
		.get(profileId);
	if (existing) {
		return existing.account_id === accountId
			? { ok: true, alreadyMine: true }
			: { ok: false, status: 409, error: "profile already claimed by another account" };
	}
	db.prepare(
		"INSERT INTO profile_claims (profile_id, account_id, claimed_at) VALUES (?, ?, ?)",
	).run(profileId, accountId, Date.now());
	return { ok: true, alreadyMine: false };
}
