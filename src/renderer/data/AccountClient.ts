/**
 * AccountClient — Stage 0 client for the account + house backend
 * (server/stage0-routes.js). Session token lives in localStorage
 * under 'bobsgame_session' (the same key the server's email/Google
 * handoff page writes). All calls go to SERVER_URL, the game server
 * origin that also serves the REST surface.
 */
import { SERVER_URL } from "../../shared/Config";
import { getOrCreateAchievementProfileId } from "./AchievementIdentity";

const SESSION_KEY = "bobsgame_session";
const HOUSE_KEY = "bobsgame_house_id";

export interface AccountInfo {
	id: string;
	email: string | null;
	username: string | null;
	displayName: string;
	hasPassword: boolean;
	hasGoogle: boolean;
	createdAt: number;
}

export interface HouseDoc {
	houseId: string;
	ownerId: string;
	templateId: string;
	name?: string;
	revision: number;
	tileOverrides: Record<string, unknown>;
	placedEntities: Array<Record<string, unknown>>;
	settings: Record<string, unknown>;
}

export class AccountError extends Error {
	status: number;
	constructor(status: number, message: string) {
		super(message);
		this.status = status;
	}
}

const base = () => SERVER_URL.replace(/\/+$/, "");

export function getSessionToken(): string | null {
	try {
		return localStorage.getItem(SESSION_KEY);
	} catch {
		return null;
	}
}

export function setSessionToken(token: string | null): void {
	try {
		if (token) localStorage.setItem(SESSION_KEY, token);
		else localStorage.removeItem(SESSION_KEY);
	} catch {
		/* storage unavailable */
	}
}

async function call<T>(
	method: string,
	pathname: string,
	body?: unknown,
	auth = true,
): Promise<T> {
	const headers: Record<string, string> = { "Content-Type": "application/json" };
	const token = getSessionToken();
	if (auth && token) headers.Authorization = `Bearer ${token}`;
	const res = await fetch(`${base()}${pathname}`, {
		method,
		headers,
		body: body === undefined ? undefined : JSON.stringify(body),
	});
	const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
	if (!res.ok || json.ok === false) {
		throw new AccountError(res.status, String(json.error || `request failed (${res.status})`));
	}
	return json as T;
}

interface SessionResponse {
	ok: boolean;
	token: string;
	account: AccountInfo;
}

export async function register(
	username: string,
	password: string,
	email?: string,
): Promise<AccountInfo> {
	const r = await call<SessionResponse>("POST", "/auth/register", { username, password, email });
	setSessionToken(r.token);
	return r.account;
}

export async function login(username: string, password: string): Promise<AccountInfo> {
	const r = await call<SessionResponse>("POST", "/auth/login", { username, password }, false);
	setSessionToken(r.token);
	return r.account;
}

export async function logout(): Promise<void> {
	try {
		await call("POST", "/auth/logout");
	} finally {
		setSessionToken(null);
	}
}

export async function me(): Promise<AccountInfo | null> {
	if (!getSessionToken()) return null;
	try {
		const r = await call<{ ok: boolean; account: AccountInfo }>("GET", "/auth/me");
		return r.account;
	} catch {
		return null;
	}
}

/** Ask the server to email a magic sign-in link. Throws AccountError(503) when unconfigured. */
export async function requestMagicLink(email: string): Promise<void> {
	await call("POST", "/auth/magic", { email }, false);
}

/** The Google sign-in start URL (full-page redirect flow). */
export function googleStartUrl(): string {
	return `${base()}/auth/google/start`;
}

// ---------- houses ----------

export async function createHouse(name = ""): Promise<HouseDoc> {
	const r = await call<{ ok: boolean; house: HouseDoc }>("POST", "/api/houses", { name });
	try {
		localStorage.setItem(HOUSE_KEY, r.house.houseId);
	} catch { /* ignore */ }
	return r.house;
}

export async function getHouse(houseId: string): Promise<{ house: HouseDoc; yourRole: string | null }> {
	return call("GET", `/api/houses/${encodeURIComponent(houseId)}`, undefined, false);
}

export async function myHouses(): Promise<Array<{ id: string; name: string; role: string; revision: number; templateId: string }>> {
	const r = await call<{ ok: boolean; houses: Array<{ id: string; name: string; role: string; revision: number; templateId: string }> }>("GET", "/api/houses");
	return r.houses;
}

export async function appendHouseOps(
	houseId: string,
	baseRevision: number,
	ops: Array<Record<string, unknown>>,
): Promise<{ revision: number; seqs: number[] }> {
	return call("POST", `/api/houses/${encodeURIComponent(houseId)}/ops`, { baseRevision, ops });
}

export function rememberedHouseId(): string | null {
	try {
		return localStorage.getItem(HOUSE_KEY);
	} catch {
		return null;
	}
}

/**
 * First-sign-in bridge: claim this browser's legacy profileId for
 * the signed-in account (one-time, server-enforced). Returns the
 * legacy character record when the server has one.
 */
export async function claimLegacyProfile(): Promise<{ alreadyMine: boolean; character: unknown }> {
	const profileId = getOrCreateAchievementProfileId();
	return call("POST", "/api/claim-profile", { profileId });
}
