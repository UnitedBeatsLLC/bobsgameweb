/**
 * Stage 0 HTTP routes — accounts, sessions, houses.
 *
 * Mounted into server/index.js's hand-rolled HTTP handler:
 *   if (stage0 && stage0.handle(req, res)) return;
 * handle() returns true when the path belongs to Stage 0 (the
 * response is then completed asynchronously inside).
 *
 * Auth surface (R1 — all three methods):
 *   POST /auth/register {username, password, email?}
 *   POST /auth/login {username, password}        (username or email)
 *   POST /auth/logout
 *   GET  /auth/me
 *   POST /auth/magic {email}                     (sends the link)
 *   GET  /auth/magic/consume?token=              (email landing page)
 *   POST /auth/magic/consume {token}
 *   GET  /auth/google/start                      (redirect to Google)
 *   GET  /auth/google/callback?code=&state=
 *
 * House surface:
 *   POST   /api/houses                           (auth)
 *   GET    /api/houses                           (auth; my houses + roles)
 *   GET    /api/houses/:id                       (public read, R2)
 *   POST   /api/houses/:id/ops                   (auth; owner/editor)
 *   GET    /api/houses/:id/ops?since=            (public read, R2)
 *   GET    /api/houses/:id/members               (public read, R2)
 *   PUT    /api/houses/:id/members               (auth; owner only)
 *   DELETE /api/houses/:id/members/:accountId    (auth; owner only)
 *   POST   /api/claim-profile {profileId}        (auth; one-time)
 *
 * Sessions travel as an HttpOnly cookie (bg_session) and/or a
 * Bearer token; the raw token is returned once at issuance.
 */
import fs from "fs";
import path from "path";
import crypto from "crypto";
import {
	hashPassword,
	verifyPassword,
	createAccount,
	publicAccount,
	getAccountByEmail,
	getAccountByUsername,
	getAccountById,
	createSession,
	resolveSession,
	destroySession,
	mailerConfigured,
	sendMagicEmail,
	createMagicToken,
	consumeMagicToken,
	googleConfigured,
	googleStartUrl,
	exchangeGoogleCode,
	verifyGoogleIdToken,
	accountForGoogleClaims,
} from "./auth.js";
import {
	createHouse,
	getHouse,
	listHousesForAccount,
	roleFor,
	canWrite,
	setMember,
	removeMember,
	listMembers,
	appendOps,
	opsSince,
	claimProfile,
} from "./houses.js";

function readJsonBody(req) {
	return new Promise((resolve, reject) => {
		let body = "";
		req.on("data", (chunk) => {
			body += chunk;
			if (body.length > 2_000_000) {
				reject(new Error("Payload too large"));
				req.destroy();
			}
		});
		req.on("end", () => {
			try {
				resolve(body ? JSON.parse(body) : {});
			} catch (e) {
				reject(e);
			}
		});
		req.on("error", reject);
	});
}

function sendJson(res, status, obj) {
	res.writeHead(status, { "Content-Type": "application/json; charset=utf-8" });
	res.end(JSON.stringify(obj));
}

function parseCookies(req) {
	const out = {};
	for (const part of String(req.headers.cookie || "").split(";")) {
		const i = part.indexOf("=");
		if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
	}
	return out;
}

const USERNAME_RE = /^[a-zA-Z0-9_.-]{3,32}$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function createStage0({
	db,
	env = process.env,
	fetchImpl = fetch,
	fetchJson = async (url) => (await fetch(url)).json(),
	charactersDir = null,
	sendMail = null,
} = {}) {
	if (!db) throw new Error("createStage0 needs a db");
	const publicBase = (env.PUBLIC_BASE_URL || "https://ws.bobsgame.com").replace(/\/$/, "");
	const gameOrigin = (env.GAME_ORIGIN || "https://bobsgame.com").replace(/\/$/, "");
	const mail = sendMail || ((to, link) => sendMagicEmail(env, to, link, fetchImpl));

	const config = () => ({
		enabled: true,
		auth: {
			password: true,
			magicLink: mailerConfigured(env) || !!sendMail,
			google: googleConfigured(env),
		},
	});

	function tokenFromReq(req) {
		const auth = req.headers.authorization || "";
		if (auth.startsWith("Bearer ")) return auth.slice(7);
		return parseCookies(req).bg_session || null;
	}

	function accountFromReq(req) {
		return resolveSession(db, tokenFromReq(req));
	}

	function issueSession(res, account) {
		const token = createSession(db, account.id);
		res.setHeader(
			"Set-Cookie",
			`bg_session=${encodeURIComponent(token)}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${30 * 24 * 3600}`,
		);
		return token;
	}

	/** Landing page for email/Google flows: stash the session, go to the game. */
	function sessionHandoffPage(res, token) {
		const page = `<!doctype html><meta charset="utf-8"><title>Signing in…</title><script>try{localStorage.setItem('bobsgame_session', ${JSON.stringify(token)});}catch(e){}location.replace(${JSON.stringify(gameOrigin + "/play/")});</script>Signing you in…`;
		res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
		res.end(page);
	}

	async function handleAuth(req, res, url, method) {
		// ---- username/password ----
		if (method === "POST" && url.pathname === "/auth/register") {
			const b = await readJsonBody(req);
			const username = String(b.username || "").toLowerCase().trim();
			const password = String(b.password || "");
			const email = b.email ? String(b.email).toLowerCase().trim() : null;
			if (!USERNAME_RE.test(username)) return sendJson(res, 400, { ok: false, error: "username must be 3-32 chars: letters, digits, _ . -" });
			if (password.length < 8) return sendJson(res, 400, { ok: false, error: "password must be at least 8 characters" });
			if (email && !EMAIL_RE.test(email)) return sendJson(res, 400, { ok: false, error: "email looks invalid" });
			if (getAccountByUsername(db, username)) return sendJson(res, 409, { ok: false, error: "username is taken" });
			if (email && getAccountByEmail(db, email)) return sendJson(res, 409, { ok: false, error: "email is already registered" });
			const account = createAccount(db, { username, email, passwordHash: hashPassword(password) });
			const token = issueSession(res, account);
			return sendJson(res, 201, { ok: true, token, account: publicAccount(account) });
		}
		if (method === "POST" && url.pathname === "/auth/login") {
			const b = await readJsonBody(req);
			const idf = String(b.username || b.email || "").toLowerCase().trim();
			const account = getAccountByUsername(db, idf) || getAccountByEmail(db, idf);
			if (!account || !account.password_hash || !verifyPassword(String(b.password || ""), account.password_hash)) {
				return sendJson(res, 401, { ok: false, error: "invalid credentials" });
			}
			const token = issueSession(res, account);
			return sendJson(res, 200, { ok: true, token, account: publicAccount(account) });
		}
		if (method === "POST" && url.pathname === "/auth/logout") {
			destroySession(db, tokenFromReq(req));
			res.setHeader("Set-Cookie", "bg_session=; Path=/; HttpOnly; Max-Age=0");
			return sendJson(res, 200, { ok: true });
		}
		if (method === "GET" && url.pathname === "/auth/me") {
			const account = accountFromReq(req);
			if (!account) return sendJson(res, 401, { ok: false, error: "not signed in" });
			return sendJson(res, 200, { ok: true, account: publicAccount(account) });
		}
		// ---- magic link ----
		if (method === "POST" && url.pathname === "/auth/magic") {
			const b = await readJsonBody(req);
			const email = String(b.email || "").toLowerCase().trim();
			if (!EMAIL_RE.test(email)) return sendJson(res, 400, { ok: false, error: "email looks invalid" });
			if (!mailerConfigured(env) && !sendMail) {
				return sendJson(res, 503, { ok: false, error: "email sign-in is not configured on this server yet" });
			}
			const token = createMagicToken(db, email);
			const link = `${publicBase}/auth/magic/consume?token=${encodeURIComponent(token)}`;
			const result = await mail(email, link);
			if (result && result.sent === false) {
				return sendJson(res, 502, { ok: false, error: "could not send the sign-in email" });
			}
			return sendJson(res, 200, { ok: true, sent: true });
		}
		if (method === "POST" && url.pathname === "/auth/magic/consume") {
			const b = await readJsonBody(req);
			const account = consumeMagicToken(db, b.token);
			if (!account) return sendJson(res, 401, { ok: false, error: "link is invalid, used, or expired" });
			const token = issueSession(res, account);
			return sendJson(res, 200, { ok: true, token, account: publicAccount(account) });
		}
		if (method === "GET" && url.pathname === "/auth/magic/consume") {
			const account = consumeMagicToken(db, url.searchParams.get("token"));
			if (!account) return sendJson(res, 401, { ok: false, error: "link is invalid, used, or expired" });
			const token = issueSession(res, account);
			return sessionHandoffPage(res, token);
		}
		// ---- Google ----
		if (method === "GET" && url.pathname === "/auth/google/start") {
			if (!googleConfigured(env)) {
				return sendJson(res, 503, { ok: false, error: "google sign-in is not configured on this server yet" });
			}
			const state = crypto.randomBytes(16).toString("hex");
			res.setHeader("Set-Cookie", `bg_oauth_state=${state}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=600`);
			res.writeHead(302, { Location: googleStartUrl(env, `${publicBase}/auth/google/callback`, state) });
			return res.end();
		}
		if (method === "GET" && url.pathname === "/auth/google/callback") {
			if (!googleConfigured(env)) return sendJson(res, 503, { ok: false, error: "google sign-in is not configured on this server yet" });
			const state = url.searchParams.get("state");
			if (!state || state !== parseCookies(req).bg_oauth_state) {
				return sendJson(res, 400, { ok: false, error: "oauth state mismatch" });
			}
			const code = url.searchParams.get("code");
			if (!code) return sendJson(res, 400, { ok: false, error: "missing code" });
			const idToken = await exchangeGoogleCode(env, code, `${publicBase}/auth/google/callback`, fetchImpl);
			if (!idToken) return sendJson(res, 401, { ok: false, error: "code exchange failed" });
			const claims = await verifyGoogleIdToken(idToken, env, fetchJson);
			if (!claims) return sendJson(res, 401, { ok: false, error: "id token verification failed" });
			const account = accountForGoogleClaims(db, claims);
			const token = issueSession(res, account);
			return sessionHandoffPage(res, token);
		}
		return false;
	}

	async function handleHouses(req, res, url, method) {
		const seg = url.pathname.split("/").filter(Boolean); // ['api','houses',...]
		if (seg[0] === "api" && seg[1] === "claim-profile" && method === "POST") {
			const account = accountFromReq(req);
			if (!account) return sendJson(res, 401, { ok: false, error: "sign in first" });
			const b = await readJsonBody(req);
			const profileId = String(b.profileId || "");
			if (!/^[a-zA-Z0-9-]{8,64}$/.test(profileId)) return sendJson(res, 400, { ok: false, error: "profileId looks invalid" });
			const claim = claimProfile(db, account.id, profileId);
			if (!claim.ok) return sendJson(res, claim.status, { ok: false, error: claim.error });
			let character = null;
			if (charactersDir) {
				try {
					const file = path.join(charactersDir, `${profileId}.json`);
					if (fs.existsSync(file)) character = JSON.parse(fs.readFileSync(file, "utf-8"));
				} catch { /* character adoption is best-effort */ }
			}
			return sendJson(res, 200, { ok: true, alreadyMine: claim.alreadyMine, character });
		}
		if (seg[0] !== "api" || seg[1] !== "houses") return false;

		if (method === "POST" && seg.length === 2) {
			const account = accountFromReq(req);
			if (!account) return sendJson(res, 401, { ok: false, error: "sign in first" });
			const b = await readJsonBody(req);
			const house = createHouse(db, account.id, {
				templateId: b.templateId ? String(b.templateId) : "GENERIC1",
				name: b.name ? String(b.name).slice(0, 80) : "",
			});
			return sendJson(res, 201, { ok: true, house });
		}
		if (method === "GET" && seg.length === 2) {
			const account = accountFromReq(req);
			if (!account) return sendJson(res, 401, { ok: false, error: "sign in first" });
			return sendJson(res, 200, { ok: true, houses: listHousesForAccount(db, account.id) });
		}
		const houseId = seg[2];
		if (!houseId) return false;
		if (method === "GET" && seg.length === 3) {
			const house = getHouse(db, houseId);
			if (!house) return sendJson(res, 404, { ok: false, error: "house not found" });
			const account = accountFromReq(req);
			return sendJson(res, 200, { ok: true, house, yourRole: account ? roleFor(db, houseId, account.id) : null });
		}
		if (method === "POST" && seg.length === 4 && seg[3] === "ops") {
			const account = accountFromReq(req);
			if (!account) return sendJson(res, 401, { ok: false, error: "sign in first" });
			const b = await readJsonBody(req);
			const result = appendOps(db, houseId, account.id, b.baseRevision, b.ops);
			if (!result.ok) return sendJson(res, result.status, { ok: false, error: result.error, currentRevision: result.currentRevision });
			return sendJson(res, 200, { ok: true, revision: result.revision, seqs: result.seqs });
		}
		if (method === "GET" && seg.length === 4 && seg[3] === "ops") {
			if (!getHouse(db, houseId)) return sendJson(res, 404, { ok: false, error: "house not found" });
			const since = parseInt(url.searchParams.get("since") || "0", 10) || 0;
			return sendJson(res, 200, { ok: true, ops: opsSince(db, houseId, since) });
		}
		if (method === "GET" && seg.length === 4 && seg[3] === "members") {
			if (!getHouse(db, houseId)) return sendJson(res, 404, { ok: false, error: "house not found" });
			return sendJson(res, 200, { ok: true, members: listMembers(db, houseId) });
		}
		if (method === "PUT" && seg.length === 4 && seg[3] === "members") {
			const account = accountFromReq(req);
			if (!account) return sendJson(res, 401, { ok: false, error: "sign in first" });
			if (roleFor(db, houseId, account.id) !== "owner") {
				return sendJson(res, 403, { ok: false, error: "only the owner can change membership" });
			}
			const b = await readJsonBody(req);
			let target = null;
			if (b.accountId) target = getAccountById(db, String(b.accountId));
			else if (b.username) target = getAccountByUsername(db, String(b.username).toLowerCase());
			else if (b.email) target = getAccountByEmail(db, String(b.email).toLowerCase());
			if (!target) return sendJson(res, 404, { ok: false, error: "no such account" });
			try {
				setMember(db, houseId, target.id, String(b.role || "visitor"));
			} catch (e) {
				return sendJson(res, 400, { ok: false, error: e.message });
			}
			return sendJson(res, 200, { ok: true, members: listMembers(db, houseId) });
		}
		if (method === "DELETE" && seg.length === 5 && seg[3] === "members") {
			const account = accountFromReq(req);
			if (!account) return sendJson(res, 401, { ok: false, error: "sign in first" });
			if (roleFor(db, houseId, account.id) !== "owner") {
				return sendJson(res, 403, { ok: false, error: "only the owner can change membership" });
			}
			try {
				removeMember(db, houseId, seg[4]);
			} catch (e) {
				return sendJson(res, 400, { ok: false, error: e.message });
			}
			return sendJson(res, 200, { ok: true, members: listMembers(db, houseId) });
		}
		return false;
	}

	function handle(req, res) {
		const url = new URL(req.url || "/", `http://${req.headers.host || "localhost"}`);
		const p = url.pathname;
		const isStage0 =
			p.startsWith("/auth/") || p === "/api/houses" || p.startsWith("/api/houses/") || p === "/api/claim-profile";
		if (!isStage0) return false;
		(async () => {
			try {
				const done = p.startsWith("/auth/")
					? await handleAuth(req, res, url, req.method)
					: await handleHouses(req, res, url, req.method);
				if (done === false) sendJson(res, 404, { ok: false, error: "not found" });
			} catch (e) {
				if (!res.headersSent) sendJson(res, 500, { ok: false, error: "stage0 error" });
				console.error("[Stage0] route error:", e?.message || e);
			}
		})();
		return true;
	}

	/** Resolve a socket handshake to an account (optional identity). */
	function accountForSocket(socket) {
		try {
			const token =
				socket?.handshake?.auth?.token ||
				parseCookies({ headers: socket?.handshake?.headers || {} }).bg_session;
			return resolveSession(db, token);
		} catch {
			return null;
		}
	}

	return { handle, config, accountForSocket };
}
