/**
 * Stage 0 acceptance tests — accounts, all three auth methods,
 * houses, the op log, and the cross-account ISOLATION matrix that
 * Stage 0 exists to prove. Runs against a real HTTP server mounting
 * stage0-routes exactly as server/index.js does, with a temp DB, a
 * capture mailer, and a test-key Google JWKS.
 *
 * Run: node server/__tests__/stage0.test.mjs
 */
import assert from "node:assert";
import crypto from "crypto";
import fs from "fs";
import { createServer } from "http";
import os from "os";
import path from "path";
import { openDb } from "../db.js";
import { createStage0 } from "../stage0-routes.js";
import { hashPassword, verifyPassword } from "../auth.js";

let passed = 0;
function ok(cond, name) {
	assert.ok(cond, name);
	passed++;
	console.log(`  ✅ ${name}`);
}

// ---------- password primitives ----------
{
	const h = hashPassword("correct horse battery");
	ok(h.startsWith("scrypt:"), "password hash is scrypt format");
	ok(verifyPassword("correct horse battery", h), "password verifies");
	ok(!verifyPassword("wrong", h), "wrong password rejected");
}

// ---------- harness ----------
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "bg-stage0-"));
const db = openDb(path.join(tmp, "test.sqlite"));
const sentMail = [];
const env = {
	...process.env,
	PUBLIC_BASE_URL: "https://ws.example.test",
	GAME_ORIGIN: "https://game.example.test",
	GOOGLE_CLIENT_ID: "test-client-id",
	GOOGLE_CLIENT_SECRET: "test-secret",
};
const { publicKey, privateKey } = crypto.generateKeyPairSync("rsa", { modulusLength: 2048 });
const jwk = publicKey.export({ format: "jwk" });
jwk.kid = "test-key-1";
jwk.alg = "RS256";
jwk.use = "sig";

const stage0 = createStage0({
	db,
	env,
	sendMail: async (to, link) => {
		sentMail.push({ to, link });
		return { sent: true };
	},
	fetchJson: async () => ({ keys: [jwk] }),
	fetchImpl: async () => ({
		ok: true,
		json: async () => ({ id_token: globalThis.__nextIdToken }),
	}),
	charactersDir: path.join(tmp, "characters"),
});
fs.mkdirSync(path.join(tmp, "characters"), { recursive: true });

const server = createServer((req, res) => {
	if (!stage0.handle(req, res)) {
		res.writeHead(404, { "Content-Type": "application/json" });
		res.end(JSON.stringify({ ok: false, error: "not found" }));
	}
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const base = `http://127.0.0.1:${server.address().port}`;

async function call(method, p, { token, body, headers = {}, redirect = "follow" } = {}) {
	const res = await fetch(base + p, {
		method,
		redirect,
		headers: {
			"Content-Type": "application/json",
			...(token ? { Authorization: `Bearer ${token}` } : {}),
			...headers,
		},
		body: body ? JSON.stringify(body) : undefined,
	});
	const text = await res.text();
	let json = null;
	try { json = JSON.parse(text); } catch { /* html pages */ }
	return { status: res.status, json, text, headers: res.headers };
}

// ---------- A: username/password ----------
const regA = await call("POST", "/auth/register", { body: { username: "alice", password: "alice-pass-1", email: "alice@example.test" } });
ok(regA.status === 201 && regA.json.token, "register alice (password) -> 201 + session token");
const tokenA = regA.json.token;
const meA = await call("GET", "/auth/me", { token: tokenA });
ok(meA.json.account.username === "alice", "/auth/me resolves alice's session");
ok((await call("POST", "/auth/register", { body: { username: "alice", password: "whatever-123" } })).status === 409, "duplicate username -> 409");
ok((await call("POST", "/auth/login", { body: { username: "alice", password: "nope-nope" } })).status === 401, "wrong password -> 401");
const loginA = await call("POST", "/auth/login", { body: { username: "alice", password: "alice-pass-1" } });
ok(loginA.status === 200 && loginA.json.token, "login with correct password -> 200");

// ---------- B: magic link ----------
const magicReq = await call("POST", "/auth/magic", { body: { email: "bob@example.test" } });
ok(magicReq.status === 200 && sentMail.length === 1, "magic link requested -> email captured by mailer");
const magicToken = new URL(sentMail[0].link).searchParams.get("token");
ok(!!magicToken, "magic email carries a token link");
const consumeB = await call("POST", "/auth/magic/consume", { body: { token: magicToken } });
ok(consumeB.status === 200 && consumeB.json.account.email === "bob@example.test", "magic consume signs bob in (account created on first use)");
const tokenB = consumeB.json.token;
ok((await call("POST", "/auth/magic/consume", { body: { token: magicToken } })).status === 401, "magic token is single-use (replay -> 401)");

// magic unconfigured on a bare instance
{
	const bare = createStage0({ db: openDb(path.join(tmp, "bare.sqlite")), env: { ...process.env } });
	const s2 = createServer((req, res) => { if (!bare.handle(req, res)) { res.writeHead(404); res.end("{}"); } });
	await new Promise((r) => s2.listen(0, "127.0.0.1", r));
	const r = await fetch(`http://127.0.0.1:${s2.address().port}/auth/magic`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email: "x@y.test" }) });
	ok(r.status === 503, "magic link without a mailer -> honest 503, not a fake send");
	const g = await fetch(`http://127.0.0.1:${s2.address().port}/auth/google/start`, { redirect: "manual" });
	ok(g.status === 503, "google start without credentials -> honest 503");
	s2.close();
}

// ---------- C: Google ----------
function makeIdToken(claims, key = privateKey) {
	const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
	const h = b64({ alg: "RS256", kid: "test-key-1", typ: "JWT" });
	const p = b64(claims);
	const sig = crypto.sign("RSA-SHA256", Buffer.from(`${h}.${p}`), key).toString("base64url");
	return `${h}.${p}.${sig}`;
}
const goodClaims = {
	iss: "https://accounts.google.com",
	aud: "test-client-id",
	exp: Math.floor(Date.now() / 1000) + 3600,
	sub: "google-sub-123",
	email: "carol@example.test",
	name: "Carol",
};
globalThis.__nextIdToken = makeIdToken(goodClaims);
const gStart = await call("GET", "/auth/google/start", { redirect: "manual" });
ok(gStart.status === 302 && (gStart.headers.get("location") || "").includes("accounts.google.com"), "google start -> 302 to Google");
const stateCookie = (gStart.headers.get("set-cookie") || "").split(";")[0];
const state = new URL(gStart.headers.get("location")).searchParams.get("state");
const gCb = await call("GET", `/auth/google/callback?code=fake-code&state=${state}`, { headers: { Cookie: stateCookie } });
ok(gCb.status === 200 && gCb.text.includes("bobsgame_session"), "google callback -> session handoff page");
const tokenC = /bobsgame_session', "([^"]+)"/.exec(gCb.text)?.[1];
const meC = await call("GET", "/auth/me", { token: tokenC });
ok(meC.json.account.email === "carol@example.test" && meC.json.account.hasGoogle, "google session resolves carol's account");
globalThis.__nextIdToken = makeIdToken(goodClaims, crypto.generateKeyPairSync("rsa", { modulusLength: 2048 }).privateKey);
const gStart2 = await call("GET", "/auth/google/start", { redirect: "manual" });
const stateCookie2 = (gStart2.headers.get("set-cookie") || "").split(";")[0];
const state2 = new URL(gStart2.headers.get("location")).searchParams.get("state");
const gBad = await call("GET", `/auth/google/callback?code=fake-code&state=${state2}`, { headers: { Cookie: stateCookie2 } });
ok(gBad.status === 401, "forged-signature id token -> 401");

// ---------- houses + the isolation matrix ----------
const houseRes = await call("POST", "/api/houses", { token: tokenA, body: { name: "Alice's House" } });
ok(houseRes.status === 201 && houseRes.json.house.templateId === "GENERIC1", "alice creates her house (GENERIC1 template, R3)");
const houseId = houseRes.json.house.houseId;
ok(houseRes.json.house.revision === 0, "new house starts at revision 0");

const ops1 = await call("POST", `/api/houses/${houseId}/ops`, {
	token: tokenA,
	body: {
		baseRevision: 0,
		ops: [
			{ kind: "furniture.place", entity: { id: "e1", itemId: "gameBob", x: 112, y: 128, rotation: 0 } },
			{ kind: "furniture.place", entity: { id: "e2", itemId: "smallTV", x: 80, y: 120, rotation: 0 } },
			{ kind: "tile.set", x: 4, y: 7, tile: 42 },
			{ kind: "settings.set", key: "welcome", value: "hi" },
		],
	},
});
ok(ops1.status === 200 && ops1.json.revision === 4 && ops1.json.seqs.length === 4, "owner appends 4 ops -> revision 4, 4 server seqs");

const readB = await call("GET", `/api/houses/${houseId}`, { token: tokenB });
ok(readB.status === 200 && readB.json.house.placedEntities.length === 2, "NON-member bob can READ the house (public visiting, R2)");
ok(readB.json.house.tileOverrides["base:4,7"] === 42 && readB.json.house.settings.welcome === "hi", "snapshot reflects the applied ops");
ok(readB.json.yourRole === null, "bob's role is null (not a member)");

const writeB = await call("POST", `/api/houses/${houseId}/ops`, { token: tokenB, body: { baseRevision: 4, ops: [{ kind: "settings.set", key: "hax", value: 1 }] } });
ok(writeB.status === 403, "ISOLATION: non-member write -> 403");
ok((await call("PUT", `/api/houses/${houseId}/members`, { token: tokenB, body: { username: "bob", role: "editor" } })).status === 403, "ISOLATION: non-owner membership change -> 403");

const inviteV = await call("PUT", `/api/houses/${houseId}/members`, { token: tokenA, body: { email: "bob@example.test", role: "visitor" } });
ok(inviteV.status === 200, "owner invites bob as visitor");
ok((await call("POST", `/api/houses/${houseId}/ops`, { token: tokenB, body: { baseRevision: 4, ops: [{ kind: "settings.set", key: "hax", value: 1 }] } })).status === 403, "ISOLATION: visitor write -> 403");

const inviteE = await call("PUT", `/api/houses/${houseId}/members`, { token: tokenA, body: { email: "bob@example.test", role: "editor" } });
ok(inviteE.status === 200, "owner promotes bob to editor");
const writeB2 = await call("POST", `/api/houses/${houseId}/ops`, { token: tokenB, body: { baseRevision: 4, ops: [{ kind: "furniture.move", entityId: "e1", x: 120, y: 128 }] } });
ok(writeB2.status === 200 && writeB2.json.revision === 5, "editor CAN write (R2: editing invite-only, and bob was invited)");
ok((await call("PUT", `/api/houses/${houseId}/members`, { token: tokenB, body: { username: "alice", role: "visitor" } })).status === 403, "ISOLATION: editor cannot change membership -> 403");

const stale = await call("POST", `/api/houses/${houseId}/ops`, { token: tokenA, body: { baseRevision: 0, ops: [{ kind: "settings.set", key: "x", value: 1 }] } });
ok(stale.status === 409 && stale.json.currentRevision === 5, "stale baseRevision -> 409 with currentRevision (no silent clobber)");

const log = await call("GET", `/api/houses/${houseId}/ops?since=0`, { token: tokenB });
ok(log.json.ops.length === 5 && log.json.ops[4].actorId === consumeB.json.account.id, "op log replays all 5 ops with actors (catch-up for R4 live editing)");
const logSince = await call("GET", `/api/houses/${houseId}/ops?since=${log.json.ops[4].seq}`);
ok(logSince.json.ops.length === 0, "ops?since=<last> is empty (caught up)");

const mine = await call("GET", "/api/houses", { token: tokenB });
ok(mine.json.houses.length === 1 && mine.json.houses[0].role === "editor", "bob's house list shows alice's house with his editor role");
ok((await call("GET", `/api/houses/${houseId}`)).status === 200, "anonymous public read works too (R2 visiting)");

// no furniture cap — "indefinitely" (old HousingSystem caps were 20/50/150)
{
	let rev = 5;
	for (let batch = 0; batch < 4; batch++) {
		const ops = Array.from({ length: 50 }, (_, i) => ({
			kind: "furniture.place",
			entity: { id: `bulk-${batch * 50 + i}`, itemId: "chair", x: i, y: batch, rotation: 0 },
		}));
		const r = await call("POST", `/api/houses/${houseId}/ops`, { token: tokenA, body: { baseRevision: rev, ops } });
		assert.equal(r.status, 200, `bulk batch ${batch} accepted`);
		rev = r.json.revision;
	}
	const h = await call("GET", `/api/houses/${houseId}`, { token: tokenA });
	ok(h.json.house.placedEntities.length === 202, "202 placed entities — no cap (indefinite editing)");
}

// ---------- profile claim ----------
const profileId = "123e4567-e89b-12d3-a456-426614174000";
fs.writeFileSync(path.join(tmp, "characters", `${profileId}.json`), JSON.stringify({ name: "LegacyYuu", map: "TOWNYUUDownstairs" }));
const claimB = await call("POST", "/api/claim-profile", { token: tokenB, body: { profileId } });
ok(claimB.status === 200 && claimB.json.character?.name === "LegacyYuu", "bob claims his legacy profile; character data returned for adoption");
ok((await call("POST", "/api/claim-profile", { token: tokenA, body: { profileId } })).status === 409, "ISOLATION: alice cannot claim bob's profile -> 409");
ok((await call("POST", "/api/claim-profile", { token: tokenB, body: { profileId } })).json.alreadyMine === true, "re-claim by the same account is a no-op success");

// ---------- logout ----------
await call("POST", "/auth/logout", { token: tokenA });
ok((await call("GET", "/auth/me", { token: tokenA })).status === 401, "logout destroys the session");

server.close();
console.log(`\n  STAGE0 TOTAL: ${passed} passed, 0 failed`);
process.exit(0);
