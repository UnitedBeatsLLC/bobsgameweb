/**
 * Stage 0 accounts & authentication — R1 (Robert, Dec 20, 2026):
 * ALL THREE sign-in methods together.
 *
 *  A. Username + password (scrypt, per-user salt, timing-safe verify)
 *  B. Email magic link (single-use, 15-minute tokens, hashed at rest;
 *     sent through the configured mailer — Resend HTTPS API when
 *     RESEND_API_KEY + MAIL_FROM are set; otherwise the method
 *     reports itself unconfigured instead of pretending)
 *  C. Google sign-in (OAuth2 authorization-code flow; ID token
 *     verified against Google's JWKS with RS256; activates when
 *     GOOGLE_CLIENT_ID + GOOGLE_CLIENT_SECRET are set)
 *
 * Sessions: 32-byte random tokens, only their SHA-256 is stored,
 * 30-day expiry. Raw tokens are returned to the client exactly once.
 */
import crypto from "crypto";

export const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;
export const MAGIC_TTL_MS = 15 * 60 * 1000;

const sha256 = (s) => crypto.createHash("sha256").update(s).digest("hex");
const newId = () => crypto.randomUUID();
const newToken = () => crypto.randomBytes(32).toString("base64url");

// ---------- passwords ----------

export function hashPassword(password) {
	const salt = crypto.randomBytes(16);
	const hash = crypto.scryptSync(password, salt, 64);
	return `scrypt:${salt.toString("hex")}:${hash.toString("hex")}`;
}

export function verifyPassword(password, stored) {
	try {
		const [scheme, saltHex, hashHex] = String(stored).split(":");
		if (scheme !== "scrypt") return false;
		const expected = Buffer.from(hashHex, "hex");
		const actual = crypto.scryptSync(password, Buffer.from(saltHex, "hex"), 64);
		return crypto.timingSafeEqual(actual, expected);
	} catch {
		return false;
	}
}

// ---------- accounts ----------

export function publicAccount(row) {
	if (!row) return null;
	return {
		id: row.id,
		email: row.email,
		username: row.username,
		displayName: row.display_name,
		hasPassword: !!row.password_hash,
		hasGoogle: !!row.google_sub,
		createdAt: row.created_at,
	};
}

export function createAccount(db, { email = null, username = null, passwordHash = null, googleSub = null, displayName = "" }) {
	const row = {
		id: newId(),
		email,
		username,
		password_hash: passwordHash,
		google_sub: googleSub,
		display_name: displayName || username || (email ? email.split("@")[0] : "player"),
		created_at: Date.now(),
	};
	db.prepare(
		"INSERT INTO accounts (id, email, username, password_hash, google_sub, display_name, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
	).run(row.id, row.email, row.username, row.password_hash, row.google_sub, row.display_name, row.created_at);
	return row;
}

export const getAccountById = (db, id) =>
	db.prepare("SELECT * FROM accounts WHERE id = ?").get(id);
export const getAccountByEmail = (db, email) =>
	db.prepare("SELECT * FROM accounts WHERE email = ?").get(String(email).toLowerCase());
export const getAccountByUsername = (db, username) =>
	db.prepare("SELECT * FROM accounts WHERE username = ?").get(String(username).toLowerCase());
export const getAccountByGoogleSub = (db, sub) =>
	db.prepare("SELECT * FROM accounts WHERE google_sub = ?").get(sub);

// ---------- sessions ----------

export function createSession(db, accountId) {
	const token = newToken();
	const now = Date.now();
	db.prepare(
		"INSERT INTO sessions (token_hash, account_id, created_at, expires_at) VALUES (?, ?, ?, ?)",
	).run(sha256(token), accountId, now, now + SESSION_TTL_MS);
	return token;
}

export function resolveSession(db, token) {
	if (!token || typeof token !== "string") return null;
	const row = db
		.prepare("SELECT * FROM sessions WHERE token_hash = ?")
		.get(sha256(token));
	if (!row || row.expires_at < Date.now()) return null;
	return getAccountById(db, row.account_id) || null;
}

export function destroySession(db, token) {
	if (!token) return;
	db.prepare("DELETE FROM sessions WHERE token_hash = ?").run(sha256(token));
}

// ---------- magic links ----------

export function mailerConfigured(env = process.env) {
	return !!(env.RESEND_API_KEY && env.MAIL_FROM);
}

export async function sendMagicEmail(env, to, link, fetchImpl = fetch) {
	if (!mailerConfigured(env)) return { sent: false, reason: "mail-not-configured" };
	const res = await fetchImpl("https://api.resend.com/emails", {
		method: "POST",
		headers: {
			Authorization: `Bearer ${env.RESEND_API_KEY}`,
			"Content-Type": "application/json",
		},
		body: JSON.stringify({
			from: env.MAIL_FROM,
			to: [to],
			subject: "Your bobbi's gayme sign-in link",
			text: `Sign in to bobbi's gayme with this link (expires in 15 minutes):\n\n${link}\n\nIf you didn't ask for this, ignore this email.`,
		}),
	});
	if (!res.ok) return { sent: false, reason: `mail-send-failed-${res.status}` };
	return { sent: true };
}

export function createMagicToken(db, email) {
	const token = newToken();
	const now = Date.now();
	db.prepare(
		"INSERT INTO auth_tokens (id, email, account_id, kind, token_hash, created_at, expires_at, used_at) VALUES (?, ?, NULL, 'magic', ?, ?, ?, NULL)",
	).run(newId(), String(email).toLowerCase(), sha256(token), now, now + MAGIC_TTL_MS);
	return token;
}

/** Consume a magic token: single-use, unexpired. Returns the account (created on first use). */
export function consumeMagicToken(db, token) {
	const row = db
		.prepare("SELECT * FROM auth_tokens WHERE token_hash = ? AND kind = 'magic'")
		.get(sha256(String(token || "")));
	if (!row || row.used_at || row.expires_at < Date.now()) return null;
	db.prepare("UPDATE auth_tokens SET used_at = ? WHERE id = ?").run(Date.now(), row.id);
	let account = getAccountByEmail(db, row.email);
	if (!account) account = createAccount(db, { email: row.email });
	return account;
}

// ---------- Google sign-in ----------

export function googleConfigured(env = process.env) {
	return !!(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET);
}

export function googleStartUrl(env, redirectUri, state) {
	const u = new URL("https://accounts.google.com/o/oauth2/v2/auth");
	u.searchParams.set("client_id", env.GOOGLE_CLIENT_ID);
	u.searchParams.set("redirect_uri", redirectUri);
	u.searchParams.set("response_type", "code");
	u.searchParams.set("scope", "openid email profile");
	u.searchParams.set("state", state);
	u.searchParams.set("access_type", "online");
	return u.toString();
}

const b64urlJson = (s) => JSON.parse(Buffer.from(s, "base64url").toString("utf-8"));

/**
 * Verify a Google ID token (RS256) against JWKS documents fetched by
 * the injected fetcher (url -> json). Checks signature, issuer,
 * audience, and expiry. Returns the claims or null.
 */
export async function verifyGoogleIdToken(idToken, env, fetchJson) {
	try {
		const [h, p, sig] = String(idToken).split(".");
		if (!h || !p || !sig) return null;
		const header = b64urlJson(h);
		const claims = b64urlJson(p);
		if (header.alg !== "RS256" || !header.kid) return null;
		if (!["https://accounts.google.com", "accounts.google.com"].includes(claims.iss)) return null;
		if (claims.aud !== env.GOOGLE_CLIENT_ID) return null;
		if (!claims.exp || claims.exp * 1000 < Date.now()) return null;
		if (!claims.sub) return null;
		const jwks = await fetchJson("https://www.googleapis.com/oauth2/v3/certs");
		const jwk = (jwks.keys || []).find((k) => k.kid === header.kid);
		if (!jwk) return null;
		const key = crypto.createPublicKey({ key: jwk, format: "jwk" });
		const ok = crypto.verify(
			"RSA-SHA256",
			Buffer.from(`${h}.${p}`),
			key,
			Buffer.from(sig, "base64url"),
		);
		return ok ? claims : null;
	} catch {
		return null;
	}
}

export async function exchangeGoogleCode(env, code, redirectUri, fetchImpl = fetch) {
	const body = new URLSearchParams({
		code,
		client_id: env.GOOGLE_CLIENT_ID,
		client_secret: env.GOOGLE_CLIENT_SECRET,
		redirect_uri: redirectUri,
		grant_type: "authorization_code",
	});
	const res = await fetchImpl("https://oauth2.googleapis.com/token", {
		method: "POST",
		headers: { "Content-Type": "application/x-www-form-urlencoded" },
		body,
	});
	if (!res.ok) return null;
	const json = await res.json();
	return json.id_token || null;
}

/** Find or create the account for verified Google claims; links by email when present. */
export function accountForGoogleClaims(db, claims) {
	let account = getAccountByGoogleSub(db, claims.sub);
	if (account) return account;
	const email = claims.email ? String(claims.email).toLowerCase() : null;
	if (email) {
		account = getAccountByEmail(db, email);
		if (account) {
			db.prepare("UPDATE accounts SET google_sub = ? WHERE id = ?").run(claims.sub, account.id);
			return getAccountById(db, account.id);
		}
	}
	return createAccount(db, {
		email,
		googleSub: claims.sub,
		displayName: claims.name || "",
	});
}
