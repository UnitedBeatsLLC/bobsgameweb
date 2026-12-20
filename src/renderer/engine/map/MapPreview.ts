/**
 * MapPreview — session state + exit banner for the Preview Room feature.
 *
 * Flow: the Map Preview picker (a dashboard scene) records a request here
 * and pops back to the world; WorldScene consumes the request on resume
 * and teleports the player into the chosen map through the SAME
 * changeMap() door-transition the game itself uses. The first begin()
 * saves a return point (map + pixel position); an on-screen banner names
 * the map being previewed and its Exit button walks the player back.
 *
 * Walking through a door mid-preview ends the session (the banner
 * disappears and the player is simply playing the game from wherever
 * the door led) — WorldScene's changeMap asks shouldAutoEnd() before
 * every transition, and begin/exit navigations suppress that check via
 * the navigation flag so the preview's own teleports don't kill it.
 *
 * In-memory only: a page reload ends any preview, which is the honest
 * behavior for a look-around tool.
 */

export interface MapReturnPoint {
	map: string;
	x: number;
	y: number;
}

let pendingRequest: string | null = null;
let returnPoint: MapReturnPoint | null = null;
let activeMap: string | null = null;
let navigating = false;

/** Picker -> world handoff: record the map the user chose. */
export function requestMapPreview(mapName: string): void {
	pendingRequest = mapName;
}

/** World consumes the pending request exactly once. */
export function consumeMapPreviewRequest(): string | null {
	const req = pendingRequest;
	pendingRequest = null;
	return req;
}

export function getMapPreviewReturnPoint(): MapReturnPoint | null {
	return returnPoint;
}

/** The return point is saved once — chained previews keep the original. */
export function saveMapPreviewReturnPoint(point: MapReturnPoint): void {
	if (!returnPoint) {
		returnPoint = point;
	}
}

export function setActivePreviewMap(mapName: string | null): void {
	activeMap = mapName;
}

export function getActivePreviewMap(): string | null {
	return activeMap;
}

export function isMapPreviewActive(): boolean {
	return activeMap !== null;
}

export function beginPreviewNavigation(): void {
	navigating = true;
}

export function endPreviewNavigation(): void {
	navigating = false;
}

/**
 * True when a map transition should end the preview session: a preview
 * is active and the transition is NOT one of the preview's own
 * begin/exit teleports (i.e. the player walked through a door).
 */
export function shouldAutoEndPreview(): boolean {
	return activeMap !== null && !navigating;
}

/** End the session state (banner removal is hideMapPreviewBanner()). */
export function clearMapPreview(): void {
	returnPoint = null;
	activeMap = null;
}

const BANNER_ID = "map-preview-banner";

/** Show the "Previewing: X — Exit preview" banner at the top of the page. */
export function showMapPreviewBanner(mapName: string, onExit: () => void): void {
	if (typeof document === "undefined") return;
	hideMapPreviewBanner();
	const banner = document.createElement("div");
	banner.id = BANNER_ID;
	banner.style.cssText =
		"position:fixed;top:10px;left:50%;transform:translateX(-50%);z-index:1200;" +
		"display:flex;align-items:center;gap:10px;padding:6px 12px;border-radius:8px;" +
		"background:rgba(10,10,26,0.92);border:1px solid #4af;color:#dff;" +
		"font:13px monospace;box-shadow:0 2px 12px rgba(0,0,0,0.5)";
	const label = document.createElement("span");
	label.textContent = `📍 Previewing: ${mapName} (walking through a door ends the preview)`;
	const btn = document.createElement("button");
	btn.textContent = "Exit preview";
	btn.style.cssText =
		"background:#123;border:1px solid #4af;color:#dff;border-radius:6px;" +
		"padding:4px 10px;cursor:pointer;font:13px monospace";
	btn.addEventListener("click", onExit);
	banner.appendChild(label);
	banner.appendChild(btn);
	document.body.appendChild(banner);
}

export function hideMapPreviewBanner(): void {
	if (typeof document === "undefined") return;
	document.getElementById(BANNER_ID)?.remove();
}

/** Test hook: reset all module state. */
export function __resetMapPreviewForTests(): void {
	pendingRequest = null;
	returnPoint = null;
	activeMap = null;
	navigating = false;
}
